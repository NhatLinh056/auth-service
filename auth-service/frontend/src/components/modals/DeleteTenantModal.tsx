import React, { useState } from 'react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useToast } from '../../contexts/ToastContext';
import { useModalA11y } from '../../hooks/useModalA11y';
import { IconAlertTriangle } from '../common/Icons';
import { tenantsService, type TenantSummary } from '../../services/tenants.service';

interface DeleteTenantModalProps {
  tenant: TenantSummary;
  isSuperAdmin: boolean;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const DeleteTenantModal: React.FC<DeleteTenantModalProps> = ({
  tenant,
  isSuperAdmin,
  isOpen,
  onClose,
  onSuccess,
}) => {
  const { lang } = useLanguage();
  const vi = lang === 'vi';
  const { showToast } = useToast();

  const [reason, setReason] = useState('');
  const [confirmName, setConfirmName] = useState('');
  const [loading, setLoading] = useState(false);

  const { handleBackdropClick } = useModalA11y(isOpen, onClose, loading);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (confirmName.trim().toLowerCase() !== tenant.name.trim().toLowerCase()) {
      showToast(
        vi ? 'Tên doanh nghiệp xác nhận không khớp' : 'Tenant name confirmation does not match',
        'error',
      );
      return;
    }

    if (isSuperAdmin && !reason.trim()) {
      showToast(
        vi ? 'Super Admin bắt buộc nhập lý do xóa doanh nghiệp' : 'Super Admin must provide a reason to delete tenant',
        'error',
      );
      return;
    }

    setLoading(true);
    try {
      await tenantsService.delete(tenant.id, reason.trim() || undefined);
      showToast(
        vi ? `Đã xóa doanh nghiệp "${tenant.name}" thành công!` : `Deleted tenant "${tenant.name}" successfully!`,
        'success',
      );
      onSuccess();
    } catch (err: any) {
      showToast(err.message || (vi ? 'Không thể xóa doanh nghiệp' : 'Failed to delete tenant'), 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="modal-backdrop show"
      id="delete-tenant-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-tenant-modal-title"
      onClick={handleBackdropClick}
    >
      <div className="modal-content" style={{ maxWidth: 540 }} onClick={(e) => e.stopPropagation()}>
        <h3 id="delete-tenant-modal-title" className="modal-title" style={{ color: 'var(--danger)' }}>
          {vi ? 'Xóa doanh nghiệp?' : 'Delete organization?'}
        </h3>

        <p className="modal-desc">
          {vi
            ? `Bạn đang thực hiện xóa vĩnh viễn doanh nghiệp "${tenant.name}".`
            : `You are permanently deleting the tenant "${tenant.name}".`}
        </p>

        {/* Safety & Invariant Banner (R-04) */}
        <div className="info-banner info-banner--danger" style={{ flexDirection: 'column', gap: 6 }}>
          <strong className="inline-code-row">
            <IconAlertTriangle size={15} />
            <span>{vi ? 'Sau khi xóa:' : 'After deletion:'}</span>
          </strong>
          <ul style={{ margin: '2px 0 0', paddingLeft: 20 }}>
            <li>
              {vi
                ? 'Mọi thành viên sẽ rời khỏi doanh nghiệp.'
                : 'All members will be removed from the organization.'}
            </li>
            <li>
              {vi
                ? 'Tài khoản người dùng và các ứng dụng của họ vẫn được giữ.'
                : 'User accounts and their apps remain available.'}
            </li>
            <li>
              {vi
                ? 'Các yêu cầu gia nhập đang chờ sẽ tự động bị hủy.'
                : 'Pending join requests will be automatically cancelled.'}
            </li>
            <li>
              {vi
                ? 'Lịch sử thay đổi vẫn được lưu.'
                : 'Change history remains available.'}
            </li>
          </ul>
        </div>

        <form onSubmit={handleSubmit}>
          {/* Reason (required for Super Admin) */}
          {isSuperAdmin && (
            <div className="form-group" style={{ marginBottom: 16 }}>
              <label className="form-label" htmlFor="delete-reason">
              {vi ? 'Lý do xóa' : 'Reason for deletion'}{' '}
                <span style={{ color: 'var(--danger)' }}>*</span>
              </label>
              <textarea
                id="delete-reason"
                className="form-control"
                rows={2}
                maxLength={500}
                required
                placeholder={vi ? 'Bắt buộc nhập lý do quản trị xóa doanh nghiệp này...' : 'Required reason for deleting this tenant...'}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                disabled={loading}
                style={{ resize: 'vertical' }}
              />
            </div>
          )}

          {/* Confirm Name Input */}
          <div className="form-group" style={{ marginBottom: 20 }}>
            <label className="form-label" htmlFor="confirm-tenant-name">
              {vi ? 'Nhập tên doanh nghiệp để xác nhận:' : 'Type tenant name to confirm:'}{' '}
              <strong style={{ color: 'var(--text-main)' }}>{tenant.name}</strong>
            </label>
            <input
              type="text"
              id="confirm-tenant-name"
              className="form-control"
              required
              placeholder={tenant.name}
              value={confirmName}
              onChange={(e) => setConfirmName(e.target.value)}
              disabled={loading}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              disabled={loading}
            >
              {vi ? 'Hủy' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="btn btn-danger"
              disabled={
                loading ||
                confirmName.trim().toLowerCase() !== tenant.name.trim().toLowerCase() ||
                (isSuperAdmin && !reason.trim())
              }
              id="btn-confirm-delete-tenant"
            >
              {loading ? (vi ? 'Đang xóa…' : 'Deleting…') : (vi ? 'Xóa doanh nghiệp' : 'Delete organization')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
