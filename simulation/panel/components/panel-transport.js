import { TelemetryTransport } from '../../../../gar-tools/web-simulator/components/telemetry-transport.mjs';
import { demoState } from './demo-model.mjs';

// Product adapter: four-servo preview and PCA9685 bridge envelope.
export class PanelTransport extends TelemetryTransport {
  constructor() {
    super({
      initialState: () => ({ i2c: { pca9685: demoState([90, 90, 90, 90]) } }),
      reduceMessage: (message, current) => message.type === 'init' ? message.state
        : message.type === 'pca9685' ? { i2c: { pca9685: message } } : current,
    });
  }
  publish(angles, enabled = true) {
    super.publish({ i2c: { pca9685: demoState(angles, enabled) } });
  }
}
export const bridgeClient = new PanelTransport();
