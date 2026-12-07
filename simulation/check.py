"""End-to-end smoke check inside the guest; runs only finite virtual motions."""
import asyncio
from aiohttp import ClientSession

async def main():
    async with ClientSession('http://127.0.0.1:8080') as client:
        async def command(action, expected=200):
            async with client.post('/api/simulation', json={'action': action}) as response:
                assert response.status == expected, await response.text()
        await command('not-a-command', 400)
        async with client.post('/api/simulation', json={'action':'neutral'},
                               headers={'Origin':'http://untrusted.invalid'}) as response:
            assert response.status == 403
        async with client.ws_connect('/ws') as ws:
            await ws.receive_json()
            await command('air-walk')
            pulses = set()
            active_seen = False
            try:
                async with asyncio.timeout(14):
                    while True:
                        message = await ws.receive_json()
                        if message.get('type') != 'pca9685':
                            continue
                        channels = message['channels'][:4]
                        if any(not c['fullOff'] and c['off'] != c['on'] for c in channels):
                            active_seen = True
                            pulses.add(tuple(c['off'] for c in channels))
                        if len(pulses) > 4:
                            break
                assert active_seen
                await command('stop')
                async with asyncio.timeout(5):
                    while True:
                        message = await ws.receive_json()
                        if message.get('type') == 'pca9685' and all(c['fullOff'] for c in message['channels']):
                            break
                async with client.get('/api/simulation') as response:
                    state = await response.json()
                    assert not state['running'] and not state['error'], state
            finally:
                await command('stop')
        await command('air-walk')
        async with asyncio.timeout(15):
            while True:
                await asyncio.sleep(0.2)
                async with client.get('/api/simulation') as response:
                    state = await response.json()
                assert not state['error'], state
                if not state['running']:
                    break
        async with client.get('/api/state') as response:
            state = await response.json()
            assert all(c['fullOff'] for c in state['i2c']['pca9685']['channels'])
        print('PASS: validation, origin rejection, C/CUSE/WebSocket PWM, stop FULL_OFF, finite motion auto-off')

asyncio.run(main())
