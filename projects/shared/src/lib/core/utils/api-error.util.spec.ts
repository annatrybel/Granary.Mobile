import { describe, expect, it } from 'vitest';
import { extractApiError } from './api-error.util';

describe('extractApiError', () => {
  it('preserves backend detail for UserMgmt.CreateFailed instead of masking it with a generic translation', () => {
    const backendError = {
      error: {
        type: 'UserMgmt.CreateFailed',
        title: 'Bad Request',
        detail: "Username 'Jan Kowalski' is invalid, can only contain letters or digits.",
      },
    };

    const translator = (code: string): string | null =>
      code === 'UserMgmt.CreateFailed' ? 'Nie udało się utworzyć użytkownika.' : null;

    const result = extractApiError(backendError, 'Fallback error', translator);

    expect(result).toContain("Username 'Jan Kowalski' is invalid");
  });

  it('preserves backend detail for UserMgmt.UpdateFailed instead of masking it with a generic translation', () => {
    const backendError = {
      error: {
        type: 'UserMgmt.UpdateFailed',
        title: 'Bad Request',
        detail: "Username 'admin' is already taken.",
      },
    };

    const translator = (code: string): string | null =>
      code === 'UserMgmt.UpdateFailed' ? 'Nie udało się zaktualizować użytkownika.' : null;

    const result = extractApiError(backendError, 'Fallback error', translator);

    expect(result).toContain("Username 'admin' is already taken.");
  });

  it('preserves backend detail for Auth.CreationFailed instead of masking it with a generic translation', () => {
    const backendError = {
      error: {
        type: 'Auth.CreationFailed',
        title: 'Bad Request',
        detail: 'Password must contain at least one digit.',
      },
    };

    const translator = (code: string): string | null =>
      code === 'Auth.CreationFailed' ? 'Nie udało się utworzyć konta.' : null;

    const result = extractApiError(backendError, 'Fallback error', translator);

    expect(result).toContain('Password must contain at least one digit.');
  });
});
