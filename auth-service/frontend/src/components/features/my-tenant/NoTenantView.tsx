import React, { useState } from 'react';
import { useLanguage } from '../../../contexts/LanguageContext';
import { useToast } from '../../../contexts/ToastContext';
import { CreateTenantModal } from '../../modals/CreateTenantModal';
import { IconBuilding, IconCheck, IconKey, IconPlus } from '../../common/Icons';
import {
  tenantsService,
  type TenantLookupResult,
  type TenantSummary,
} from '../../../services/tenants.service';

interface NoTenantViewProps {
  onCreated: (newTenant: TenantSummary) => void;
  onApplied: () => void;
}

export const NoTenantView: React.FC<NoTenantViewProps> = ({
  onCreated,
  onApplied,
}) => {
  const { lang } = useLanguage();
  const vi = lang === 'vi';
  const { showToast } = useToast();

  const [isCreateOpen, setIsCreateOpen] = useState(false);

  // Lookup state
  const [tenantIdInput, setTenantIdInput] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [verifiedTenant, setVerifiedTenant] = useState<TenantLookupResult | null>(null);

  // Submit apply state
  const [applying, setApplying] = useState(false);

  // UUID v4 format regex
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  const handleVerifyId = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const id = tenantIdInput.trim();
    if (!id) {
      setLookupError(vi ? 'Vui lòng nhập Tenant ID UUID' : 'Please enter UUID Tenant ID');
      setVerifiedTenant(null);
      return;
    }

    if (!uuidRegex.test(id)) {
      setLookupError(vi ? 'Tenant ID phải là định dạng UUID hợp lệ (ví dụ: 8d262b9a-4e2a-4639-b94f-a728b762551f)' : 'Tenant ID must be a valid UUID format');
      setVerifiedTenant(null);
      return;
    }

    setLookupLoading(true);
    setLookupError(null);
    setVerifiedTenant(null);

    try {
      const result = await tenantsService.lookup(id);
      setVerifiedTenant(result);
    } catch (err: any) {
      setLookupError(err.message || (vi ? 'Không tìm thấy doanh nghiệp với Tenant ID này' : 'Tenant not found with this ID'));
      setVerifiedTenant(null);
    } finally {
      setLookupLoading(false);
    }
  };

  const handleConfirmApply = async () => {
    if (!verifiedTenant) return;
    setApplying(true);
    try {
      await tenantsService.applyJoin(verifiedTenant.id);
      showToast(
        vi
          ? `Đã gửi yêu cầu xin gia nhập doanh nghiệp "${verifiedTenant.name}". Vui lòng chờ Chủ sở hữu phê duyệt!`
          : `Sent join request to "${verifiedTenant.name}". Please wait for Owner approval!`,
        'success',
      );
      onApplied();
    } catch (err: any) {
      showToast(err.message || (vi ? 'Không thể gửi yêu cầu gia nhập' : 'Failed to submit join request'), 'error');
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="page-container page-container--narrow">
      <div className="page-header">
        <div>
          <h1 className="page-title">{vi ? 'Doanh nghiệp của tôi' : 'My organization'}</h1>
          <p className="page-subtitle">{vi ? 'Tạo doanh nghiệp hoặc xin gia nhập doanh nghiệp đã có.' : 'Create an organization or request to join one.'}</p>
        </div>
      </div>
      <div className="card-panel" id="scene6ActionPanelClean">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              {vi ? 'Tham gia hoặc tạo doanh nghiệp' : 'Join or create an organization'}
            </h2>
            <p className="card-subtitle">
              {vi
                ? 'Tạo doanh nghiệp của bạn, hoặc nhập mã do chủ doanh nghiệp cung cấp để xin gia nhập.'
                : 'Create your own organization, or enter the code its owner gave you to request access.'}
            </p>
          </div>
          <span className="badge badge-secondary">
            {vi ? 'Chưa tham gia' : 'Not joined'}
          </span>
        </div>

        <div className="panel-body">
          <div className="grid-2-col">
            {/* Option 1: Create Tenant */}
            <div className="option-tile option-tile-center">
              <div>
                <div className="icon-well icon-well--lg">
                  <IconBuilding size={22} />
                </div>
                <strong style={{ fontSize: 16, color: 'var(--text-main)', display: 'block', marginBottom: 8 }}>
                  {vi ? 'Tạo doanh nghiệp mới' : 'Create organization'}
                </strong>
                <p className="card-subtitle" style={{ marginBottom: 16 }}>
                  {vi
                    ? 'Bạn sẽ là chủ sở hữu và có thể quản lý thành viên.'
                    : 'You become its owner and can manage members.'}
                </p>
              </div>

              <button
                type="button"
                className="btn btn-primary btn-block"
                onClick={() => setIsCreateOpen(true)}
                id="btn-open-create-tenant-modal"
              >
                <IconPlus size={14} />
                <span>{vi ? 'Tạo doanh nghiệp' : 'Create organization'}</span>
              </button>
            </div>

            {/* Option 2: Join by Tenant ID */}
            <div className="option-tile">
              <div>
                <div className="option-tile-center">
                  <div className="icon-well icon-well--lg icon-well--teal">
                    <IconKey size={22} />
                  </div>
                  <strong style={{ fontSize: 16, color: 'var(--text-main)', display: 'block', marginBottom: 8 }}>
                    {vi ? 'Xin gia nhập doanh nghiệp' : 'Request to join'}
                  </strong>
                  <p className="card-subtitle" style={{ marginBottom: 16 }}>
                    {vi
                      ? 'Nhập Tenant ID do chủ doanh nghiệp cung cấp, kiểm tra tên rồi gửi yêu cầu.'
                      : 'Enter the Tenant ID from the owner, check the name, then send your request.'}
                  </p>
                </div>

                {/* Input + Verify Button */}
                <label className="form-label" htmlFor="input-lookup-tenant-id">
                  {vi ? 'Tenant ID của doanh nghiệp' : 'Organization Tenant ID'}
                </label>
                <form onSubmit={handleVerifyId} className="inline-code-row" style={{ width: '100%', marginBottom: 12 }}>
                  <input
                    type="text"
                    id="input-lookup-tenant-id"
                    className="form-control form-control-mono"
                    placeholder={vi ? 'Nhập Tenant ID UUID...' : 'Enter UUID Tenant ID...'}
                    value={tenantIdInput}
                    onChange={(e) => {
                      setTenantIdInput(e.target.value);
                      if (lookupError) setLookupError(null);
                    }}
                    disabled={lookupLoading || applying}
                  />
                  <button
                    type="submit"
                    className="btn btn-secondary btn-sm"
                    disabled={lookupLoading || applying || !tenantIdInput.trim()}
                    id="btn-verify-tenant-id"
                  >
                    {lookupLoading ? (vi ? 'Đang tra…' : 'Checking…') : (vi ? 'Kiểm tra' : 'Check')}
                  </button>
                </form>

                {/* Error Banner */}
                {lookupError && (
                  <div className="info-banner info-banner--danger" role="alert" style={{ marginBottom: 12 }}>
                    {lookupError}
                  </div>
                )}

                {/* Verified Result Card */}
                {verifiedTenant && (
                  <div className="info-banner info-banner--success" style={{ flexDirection: 'column', gap: 4, marginBottom: 12 }}>
                    <div className="inline-code-row" style={{ fontWeight: 600, fontSize: 12 }}>
                      <IconCheck size={13} />
                      <span>{vi ? 'Đã tìm thấy doanh nghiệp' : 'Organization found'}</span>
                    </div>
                    <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-main)' }}>
                      {verifiedTenant.name}
                    </div>
                    {verifiedTenant.description && (
                      <div className="card-subtitle" style={{ margin: 0 }}>
                        {verifiedTenant.description}
                      </div>
                    )}
                    <div className="form-hint" style={{ marginTop: 2 }}>
                      {vi ? 'Chủ sở hữu:' : 'Owner:'}{' '}
                      <strong style={{ color: 'var(--text-main)' }}>{verifiedTenant.ownerName || verifiedTenant.ownerEmail}</strong>
                      {verifiedTenant.ownerName && verifiedTenant.ownerEmail && (
                        <code style={{ marginLeft: 4 }}>({verifiedTenant.ownerEmail})</code>
                      )}{' '}
                      | {vi ? 'Thành viên:' : 'Members:'} <strong>{verifiedTenant.memberCount}</strong>
                    </div>
                  </div>
                )}
              </div>

              {/* Confirm Apply Button */}
              <button
                type="button"
                className="btn btn-primary btn-block"
                onClick={handleConfirmApply}
                disabled={!verifiedTenant || applying}
                id="btn-confirm-apply-tenant"
              >
                {applying
                  ? (vi ? 'Đang gửi yêu cầu…' : 'Submitting…')
                  : (vi ? 'Gửi yêu cầu gia nhập' : 'Send join request')}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Modal create tenant */}
      <CreateTenantModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onSuccess={(newTenant) => {
          setIsCreateOpen(false);
          onCreated(newTenant);
        }}
      />
    </div>
  );
};
