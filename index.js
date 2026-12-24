/**
 * @format
 */

import 'react-native-url-polyfill/auto';
import { Buffer } from 'buffer';
import process from 'process';

if (typeof global.Buffer === 'undefined') {
  global.Buffer = Buffer;
}
if (typeof global.process === 'undefined') {
  global.process = process;
}

import { AppRegistry } from 'react-native';
import App from './App';
import { name as appName } from './app.json';
import { registerBackgroundPushHandler } from './src/api/services/push-notification-service';

registerBackgroundPushHandler();
AppRegistry.registerComponent(appName, () => App);
