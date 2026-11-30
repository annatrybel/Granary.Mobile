export function formatDisplayRange(pageNumber: number, pageSize: number, totalCount: number): string {
  if (totalCount === 0) return '0 z 0';
  const start = (pageNumber - 1) * pageSize + 1;
  const end = Math.min(pageNumber * pageSize, totalCount);
  return `${start}–${end} z ${totalCount}`;
}

export function buildPagesList(currentPage: number, totalPages: number): (number | string)[] {
  if (totalPages <= 5) return Array.from({ length: totalPages }, (_, i) => i + 1);
  if (currentPage <= 3) return [1, 2, 3, '...', totalPages];
  if (currentPage >= totalPages - 2) return [1, '...', totalPages - 2, totalPages - 1, totalPages];
  return [1, '...', currentPage, '...', totalPages];
}
