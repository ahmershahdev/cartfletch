import { registerRootComponent } from 'expo';
import App from '../App';

jest.mock('expo', () => ({ registerRootComponent: jest.fn() }));
jest.mock('../App', () => function Cartfletch() {});

test('Expo registers the marketplace entry point once', () => {
  require('../index');
  expect(registerRootComponent).toHaveBeenCalledTimes(1);
  expect(registerRootComponent).toHaveBeenCalledWith(App);
});
