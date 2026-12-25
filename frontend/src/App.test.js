import { render, screen } from '@testing-library/react';
import App from './App';

test('shows the login page when nobody is signed in', async () => {
  render(<App />);
  expect(await screen.findByPlaceholderText('Enter password')).toBeInTheDocument();
});
