import Button from '../ui/Button';

export default function AdminPagination({ pagination, onPageChange }) {
  if (!pagination) return null;
  const { page = 1, totalPages = 1, total = 0 } = pagination;
  if (total === 0 && totalPages <= 1) return null;

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
      <p className="font-body text-body-sm text-on-surface-muted tabular-nums">
        Page {page} of {totalPages} • Total records: {total}
      </p>
      <div className="flex items-center gap-3">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
        >
          Previous
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
