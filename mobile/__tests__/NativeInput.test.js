import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react-native';
import NativeInput from '../components/NativeInput';
const styleSet = {};
const palette = { muted: '#526a81', line: '#d5e3ef' };
const props = {
  styleSet,
  palette,
  label: 'Password',
  placeholder: 'Unique password',
  onChangeText: jest.fn(),
  secureTextEntry: true,
  strength: true,
};
test('password starts hidden, toggles visibly and reports strength', async () => {
  await render(<NativeInput {...props} value="a" />);
  expect(screen.getByLabelText('Password').props.secureTextEntry).toBe(true);
  expect(screen.getByText('Too short.')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Show password'));
  expect(screen.getByLabelText('Password').props.secureTextEntry).toBe(false);
  await fireEvent.press(screen.getByLabelText('Hide password'));
  expect(screen.getByLabelText('Password').props.secureTextEntry).toBe(true);
  await fireEvent.changeText(screen.getByLabelText('Password'), 'strong-unique-password-123');
  expect(props.onChangeText).toHaveBeenCalledWith('strong-unique-password-123');
});
test.each([
  ['', 'Use 12 or more characters.'],
  ['aaaaaaaaaaaa', 'Fair. Add length.'],
  ['abc123DEFghj', 'Good strength.'],
  ['Unique-password-1234', 'Strong password.'],
])('strength for %s', async (value, description) => {
  await render(<NativeInput {...props} value={value} />);
  expect(screen.getByText(description)).toBeTruthy();
});
test('email field has accessible label and disables auto capitalization', async () => {
  await render(
    <NativeInput
      styleSet={styleSet}
      palette={palette}
      label="Email address"
      keyboardType="email-address"
      value=""
      onChangeText={jest.fn()}
      placeholder="you@example.test"
    />,
  );
  expect(screen.getByLabelText('Email address').props.autoCapitalize).toBe('none');
  expect(screen.queryByLabelText('Show password')).toBeNull();
});
