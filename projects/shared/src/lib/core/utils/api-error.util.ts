export type ErrorCodeTranslator = (code: string) => string | null | undefined;

let activeErrorTranslator: ErrorCodeTranslator | null = null;

export function registerApiErrorTranslator(translator: ErrorCodeTranslator | null): void {
  activeErrorTranslator = translator;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function getValidationMessages(value: unknown): string[] {
  if (!isRecord(value)) return [];

  return Object.values(value).flatMap(message => {
    if (typeof message === 'string' && message.trim()) return [message];
    if (Array.isArray(message)) {
      return message.filter((item): item is string => typeof item === 'string' && !!item.trim());
    }
    return [];
  });
}

const DETAIL_PRIORITY_ERROR_TYPES = new Set([
  'UserMgmt.CreateFailed',
  'UserMgmt.UpdateFailed',
  'Auth.CreationFailed',
]);

export function extractApiError(
  error: unknown,
  fallback: string,
  translator?: ErrorCodeTranslator
): string {
  if (!isRecord(error)) return fallback;

  const body = error['error'];
  if (typeof body === 'string' && body.trim()) return body;
  if (!isRecord(body)) return fallback;

  const lookup = translator ?? activeErrorTranslator;
  const errorType = typeof body['type'] === 'string' ? body['type'].trim() : '';
  const detail = body['detail'];
  const detailText = typeof detail === 'string' ? detail.trim() : '';
  const validationErrors = getValidationMessages(body['errors']).join(' ');

  if (DETAIL_PRIORITY_ERROR_TYPES.has(errorType) && detailText) {
    return detailText;
  }

  if (errorType && errorType !== 'Validation.Failed') {
    const localized = lookup?.(errorType);
    if (typeof localized === 'string' && localized.trim()) {
      return localized;
    }
  }

  const title = body['title'];
  const isValidationError =
    errorType === 'Validation.Failed' || title === 'One or more validation errors occurred.';

  if (validationErrors && (isValidationError || !detailText)) {
    return validationErrors;
  }

  if (errorType === 'Validation.Failed') {
    const localizedValidation = lookup?.(errorType);
    if (typeof localizedValidation === 'string' && localizedValidation.trim()) {
      return localizedValidation;
    }
  }

  for (const key of ['detail', 'message']) {
    const message = body[key];
    if (typeof message === 'string' && message.trim()) return message;
  }

  return validationErrors || (typeof title === 'string' && title.trim() ? title : fallback);
}
