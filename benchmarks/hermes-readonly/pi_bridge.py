"""Give Pi ownership of a Hermes benchmark turn while retaining fixture scoring."""
import json
import subprocess
import time
from pathlib import Path


class PiBridge:
    def __init__(self, args, runner, workspace, trace):
        self.args = args
        self.runner = runner
        self.workspace = workspace
        self.trace = trace
        self.process = None
        self.active = None
        self.last = {}

    def write(self, value):
        self.process.stdin.write(json.dumps(value) + '\n')
        self.process.stdin.flush()

    def read(self):
        line = self.process.stdout.readline()
        if not line:
            raise RuntimeError('Pi subprocess ended before returning a turn')
        return json.loads(line)

    def exchange(self, body):
        if self.last:
            raise RuntimeError('Hermes issued another request after Pi owned the turn')
        if self.process is None:
            system = '\n\n'.join(m['content'] for m in body['messages'] if m['role'] == 'system')
            self.process = subprocess.Popen(
                ['node', str(self.runner)], cwd=self.workspace, text=True,
                stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            )
            self.write(dict(baseUrl=self.args.base_url, model=self.args.model, context=self.args.context,
                            maxTokens=self.args.max_tokens, cwd=str(self.workspace), system=system,
                            tools=[t['function'] for t in body['tools']], deadline=self.args.turn_timeout))
            ready = self.read()
            if ready.get('ready') is not True:
                raise RuntimeError('Pi did not initialize')
            with self.trace.open('a') as output:
                output.write(json.dumps({'case': self.active.case_id, **ready}) + '\n')
        user = next(m['content'] for m in reversed(body['messages']) if m['role'] == 'user')
        self.write(dict(prompt=user, temperature=body.get('temperature')))
        while True:
            event = self.read()
            if 'tool' not in event:
                self.last = event
                return event
            self.write({'result': self.active.call(event['tool'], event['args'])})

    def response(self, httpx, request, body):
        event = self.exchange(body)
        now = int(time.time())
        meta = dict(id='pi-benchmark', model=body['model'], created=now)
        text = event.get('text', '') if event.get('stop') == 'stop' else (
            f"Pi runtime ended with {event.get('stop')}: {event.get('error') or 'no final answer'}")
        if not body.get('stream'):
            return httpx.Response(200, request=request, json={**meta, 'object': 'chat.completion',
                'choices': [{'index': 0, 'finish_reason': 'stop', 'message': {'role': 'assistant', 'content': text}}]})
        chunks = [
            dict(index=0, delta={'role': 'assistant', 'content': text}, finish_reason=None),
            dict(index=0, delta={}, finish_reason='stop'),
        ]
        payload = ''.join('data: ' + json.dumps({**meta, 'object': 'chat.completion.chunk',
                                                'choices': [chunk]}) + '\n\n' for chunk in chunks)
        return httpx.Response(200, request=request, content=payload + 'data: [DONE]\n\n',
                              headers={'Content-Type': 'text/event-stream'})

    def close(self):
        if self.process is not None:
            self.process.stdin.close()
            try:
                self.process.wait(timeout=3)
            except subprocess.TimeoutExpired:
                self.process.kill()
                self.process.wait()
            self.process.stdout.close()
            self.process = None
