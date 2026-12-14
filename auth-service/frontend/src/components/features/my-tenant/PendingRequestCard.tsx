import React, { useState } from 'react';
import { useLanguage } from '../../../contexts/LanguageContext';
import { useToast } from '../../../contexts/ToastContext';
import { ConfirmDialog } from '../../common/ConfirmDialog';
import { IconAlertTriangle } from '../../common/Icons';
import { formatUserIdentifier } from '../../../utils/format-user';
import { tenantsService, type TenantJoinRequest } from '../../../services/tenants.service';

interface PendingRequestCardProps {
  request: TenantJoinRequest;
  onCancelled: () => void;
}

export const PendingRequestCard: React.FC<PendingRequestCardProps> = ({
  request,
  onCancelled,
}) => {
  const { lang } = useLanguage();
  const vi = lang === 'vi';
  const { showToast } = useToast();

  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const formatDate = (iso?: string) => {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      return d.toLocaleString(vi ? 'vi-VN' : 'en-US', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  const handleCancel = async () => {
    setCancelling(true);
    try {
      await tenantsService.cancelJoinRequest(request.id);
      showToast(
        vi ? 'Đã hủy yêu cầu gia nhập doanh nghiệp thành công.' : 'Cancelled join request successfully.',
        'info',
      );
      setConfirmCancelOpen(false);
      onCancelled();
    } catch (err: any) {
      showToast(err.message || (vi ? 'Không thể hủy yêu cầu' : 'Failed to cancel request'), 'error');
    } finally {
      setCancelling(false);
    }
  };

  const targetTenant = request.tenant;

  return (
    <div className="page-container page-container--narrow card-stack">
      <div className="page-header">
        <div>
          <h1 className="page-title">{vi ? 'Doanh nghiệp của tôi' : 'My organization'}</h1>
          <p className="page-subtitle">{vi ? 'Theo dõi yêu cầu gia nhập đang chờ duyệt.' : 'Track your pending join request.'}</p>
        </div>
      </div>
      {/* CASE 1: PENDING REQUEST CARD */}
      <div
        id="scene6PendingCard"
        className="card"
        style={{
          background: 'var(--warning-subtle)',
          borderColor: 'var(--warning-border)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
          <div>
            <div className="inline-code-row" style={{ flexWrap: 'wrap' }}>
              <span className="badge badge-warning">{vi ? 'Chờ duyệt' : 'Pending'}</span>
              <strong style={{ color: 'var(--warning)', fontSize: 14 }}>
                {vi ? 'Yêu cầu gia nhập đang chờ duyệt' : 'Your join request is pending'}
              </strong>
            </div>

            <p style={{ fontSize: 13, color: 'var(--text-main)', margin: '8px 0 4px' }}>
              {vi ? 'Doanh nghiệp:' : 'Organization:'}{' '}
              <strong>{targetTenant?.name || (vi ? 'Doanh nghiệp' : 'Organization')}</strong>{' '}
              {targetTenant?.id && (
                <span className="form-hint">
                  (Tenant ID: <code className="mono-tag">{targetTenant.id}</code>)
                </span>
              )}
            </p>

            {targetTenant?.owner && (
              <p className="card-subtitle" style={{ margin: '2px 0' }}>
                {vi ? 'Chủ sở hữu:' : 'Owner:'} <strong style={{ color: 'var(--text-main)' }}>{formatUserIdentifier(targetTenant.owner, lang)}</strong>
              </p>
            )}

            <p className="form-hint">
              {vi ? 'Gửi yêu cầu lúc:' : 'Submitted at:'} {formatDate(request.createdAt)}
            </p>
          </div>

          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={() => setConfirmCancelOpen(true)}
            id="btn-cancel-pending-request"
          >
            {vi ? 'Hủy yêu cầu' : 'Cancel request'}
          </button>
        </div>

        <div
          className="inline-code-row"
          style={{
            marginTop: 14,
            paddingTop: 12,
            borderTop: '1px solid var(--warning-border)',
            fontSize: 12,
            color: 'var(--warning)',
            alignItems: 'flex-start',
          }}
        >
          <IconAlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>
            {vi
              ? 'Bạn có thể chờ chủ doanh nghiệp duyệt hoặc hủy yêu cầu để tạo hay xin gia nhập doanh nghiệp khác.'
              : 'Wait for the owner to approve, or cancel this request before creating or joining another organization.'}
          </span>
        </div>
      </div>

      {/* Confirmation Dialog for Cancel */}
      <ConfirmDialog
        isOpen={confirmCancelOpen}
        title={vi ? 'Hủy yêu cầu gia nhập?' : 'Cancel join request?'}
        message={
          vi
            ? `Bạn có chắc chắn muốn hủy yêu cầu xin gia nhập doanh nghiệp "${targetTenant?.name || 'mục tiêu'}" không? Sau khi hủy, bạn có thể tạo doanh nghiệp mới hoặc gửi yêu cầu khác.`
            : `Are you sure you want to cancel your join request to "${targetTenant?.name || 'target'}"? Once cancelled, you can create a new tenant or apply to another.`
        }
        confirmText={cancelling ? (vi ? 'Đang hủy…' : 'Cancelling…') : (vi ? 'Hủy yêu cầu' : 'Cancel request')}
        cancelText={vi ? 'Giữ yêu cầu' : 'Keep request'}
        variant="warning"
        isLoading={cancelling}
        onConfirm={handleCancel}
        onClose={() => setConfirmCancelOpen(false)}
      />
    </div>
  );
};
