"""VirtualBox-only controls around the unmodified GAR bridge and C application."""
import asyncio
import csv
import json
import os
from pathlib import Path
import signal
import sys

APP_SIMULATION = Path(__file__).resolve().parent
ROOT = Path(os.environ.get('GAR_PRODUCT_ROOT', APP_SIMULATION.parents[2])).resolve()
with (ROOT / 'product.json').open(encoding='utf-8') as stream:
    product = json.load(stream)
RUNTIME = ROOT / product['components']['tools'] / 'targets/linux-device/runtime'
I2C_CONFIG = ROOT / product['hardware']['i2c']
SERVO_CONFIG = ROOT / product['hardware']['servo_calibration']
sys.path.insert(0, str(RUNTIME / 'web-bridge'))
sys.path.insert(0, str(RUNTIME / 'hardware-csv'))
from virtual_device import require_virtual_i2c
with (I2C_CONFIG).open(newline='') as stream:
    _i2c = list(csv.DictReader(stream))
if len(_i2c) != 1:
    raise ValueError('Expected one common I2C runtime row')
I2C_DEVICE = _i2c[0]['dev']
os.environ.update(GAR_HARDWARE_DIR=str(I2C_CONFIG.parent),
                  GAR_I2C_CONFIG=str(I2C_CONFIG),
                  GAR_SERVO_CONFIG=str(SERVO_CONFIG))
import bridge
from aiohttp import web

task = None
process = None
status = {'action': 'stop', 'running': False, 'error': None}
lock = asyncio.Lock()

def require_virtual_device():
    require_virtual_i2c(I2C_DEVICE)

async def cli(*args):
    global process
    require_virtual_device()
    process = await asyncio.create_subprocess_exec(
        os.environ.get('GAR_SERVOCTL', str(APP_SIMULATION.parent / 'build/host/gar-servoctl')), *args,
        stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
    try:
        output, _ = await asyncio.wait_for(process.communicate(), 15)
        if process.returncode:
            raise RuntimeError(output.decode(errors='replace')[-1500:])
    finally:
        if process.returncode is None:
            process.send_signal(signal.SIGTERM)
            try:
                await asyncio.wait_for(process.wait(), 3)
            except asyncio.TimeoutError:
                process.kill()
                await process.wait()
        process = None

async def motion(action):
    status.update(action=action, running=True, error=None)
    try:
        await cli('neutral', 'all', '--hold-ms', '1000', '--ack-all')
        if action == 'air-walk':
            await cli('air-walk', '--amplitude', '250', '--cycles', '3',
                      '--step-ms', '500', '--pause-ms', '100', '--ack-all',
                      '--ack-neutral-known', '--body-lifted')
    except asyncio.CancelledError:
        raise
    except Exception as exc:
        status['error'] = str(exc)
    finally:
        status['running'] = False

async def stop():
    global task
    if task and not task.done():
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass
    task = None
    await cli('off', 'all')
    status.update(action='stop', running=False)

async def command(request):
    global task
    # Same-origin JSON only, in addition to GAR's host/origin middleware.
    if request.content_type != 'application/json':
        raise web.HTTPUnsupportedMediaType()
    try:
        data = await request.json()
    except ValueError:
        raise web.HTTPBadRequest()
    action = data.get('action') if isinstance(data, dict) else None
    if action not in ('neutral', 'air-walk', 'stop'):
        raise web.HTTPBadRequest(text='Unsupported simulation action')
    async with lock:
        await stop()
        if action != 'stop':
            task = asyncio.create_task(motion(action))
    return web.json_response({'ok': True})

async def get_status(request):
    return web.json_response(dict(status, backend='VirtualBox / C / CUSE I2C', buildId=os.environ.get('GAR_BUILD_ID'),pid=os.getpid()))

async def panel(request):
    if request.match_info['path_info'] in ('', 'index.html'):
        html = (APP_SIMULATION / 'panel/index.html').read_text()
        html = html.replace('</body>', '<script type="module" src="/vm-panel.js"></script></body>')
        return web.Response(text=html, content_type='text/html')
    return await bridge.panel_file_handler(request)

async def cleanup(app):
    await stop()

def create_application():
    app = web.Application(middlewares=[bridge.browser_access_middleware,
                                      bridge.validation_error_middleware], client_max_size=2048)
    app.router.add_get('/ws', bridge.websocket_handler)
    app.router.add_get('/api/state', bridge.api_state)
    app.router.add_get('/api/simulation', get_status)
    app.router.add_post('/api/simulation', command)
    app.router.add_get('/vm-panel.js', lambda request: web.FileResponse(APP_SIMULATION / 'vm-panel.js'))
    app.router.add_get('/{path_info:.*}', panel)
    app.on_cleanup.append(cleanup)
    return app

if __name__ == '__main__':
    require_virtual_device()
    bridge.PANEL_DIR = APP_SIMULATION / 'panel'
    bridge.PANEL_DIR_CONFIG = APP_SIMULATION / 'no-panel-override'
    bridge.create_application = create_application
    asyncio.run(bridge.main())
