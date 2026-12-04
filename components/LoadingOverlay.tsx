type LoadingOverlayProps = {
  label: string;
};

export default function LoadingOverlay({ label }: LoadingOverlayProps) {
  return (
    <div className="loading-overlay" role="status" aria-live="polite">
      <div className="loading-dialog">
        <span className="loading-spinner" aria-hidden="true" />
        <strong>{label}</strong>
        <span className="sub">กรุณารอสักครู่</span>
      </div>
    </div>
  );
}
