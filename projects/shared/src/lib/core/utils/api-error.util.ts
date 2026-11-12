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

export function extractApiError(error: unknown, fallback: string): string {
  if (!isRecord(error)) return fallback;

  const body = error['error'];
  if (typeof body === 'string' && body.trim()) return body;
  if (!isRecord(body)) return fallback;

  const errors = getValidationMessages(body['errors']).join(' ');
  const detail = body['detail'];
  const title = body['title'];
  const isValidationError = title === 'One or more validation errors occurred.';

  if (errors && (isValidationError || (typeof detail !== 'string' || !detail.trim()))) {
    return errors;
  }

  for (const key of ['detail', 'message']) {
    const message = body[key];
    if (typeof message === 'string' && message.trim()) return message;
  }

  return (errors || (typeof title === 'string' && title.trim() ? title : fallback));
}
