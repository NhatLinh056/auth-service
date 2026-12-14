import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useLanguage } from '../../../contexts/LanguageContext';
import { useToast } from '../../../contexts/ToastContext';
import { DataTable, type Column } from '../../common/DataTable';
import { EmptyState } from '../../common/EmptyState';
import { IconAlertTriangle, IconBuilding, IconCopy, IconFileText, IconRefresh, IconSearch } from '../../common/Icons';
import { TransferOwnerModal } from '../../modals/TransferOwnerModal';
import { DeleteTenantModal } from '../../modals/DeleteTenantModal';
import { TenantAuditModal } from '../../modals/TenantAuditModal';
import { EditTenantModal } from '../../modals/EditTenantModal';
import { formatUserIdentifier } from '../../../utils/format-user';
import {
  tenantsService,
  type TenantSummary,
  type TenantMember,
} from '../../../services/tenants.service';

export const AdminTenantsPage: React.FC = () => {
  const { lang } = useLanguage();
  const vi = lang === 'vi';
  const { showToast } = useToast();

  const [tenants, setTenants] = useState<TenantSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modal states
  const [editTarget, setEditTarget] = useState<TenantSummary | null>(null);
  const [auditTarget, setAuditTarget] = useState<{ id?: string; name?: string } | null>(null);
  const [transferTarget, setTransferTarget] = useState<TenantSummary | null>(null);
  const [transferMembers, setTransferMembers] = useState<TenantMember[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<TenantSummary | null>(null);

  const loadTenants = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await tenantsService.list();
      setTenants(data);
    } catch (err: any) {
      const msg = err?.message || (vi ? 'Không thể tải danh sách doanh nghiệp' : 'Failed to load tenants');
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [vi, showToast]);

  useEffect(() => {
    loadTenants();
  }, [loadTenants]);

  // Reset pagination on search
  useEffect(() => {
    setCurrentPage(1);
  }, [search]);

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    showToast(
      vi ? `Đã sao chép ${label} vào clipboard.` : `Copied ${label} to clipboard.`,
      'info',
    );
  };

  const handleOpenTransfer = async (t: TenantSummary) => {
    setTransferTarget(t);
    try {
      const mems = await tenantsService.getMembers(t.id);
      setTransferMembers(mems);
    } catch {
      setTransferMembers(t.members || []);
    }
  };

  const filteredTenants = useMemo(() => {
    let list = [...tenants];
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter((t) => {
        const name = (t.name || '').toLowerCase();
        const id = (t.id || '').toLowerCase();
        const ownerEmail = (t.owner?.email || '').toLowerCase();
        const ownerName = (t.owner?.name || '').toLowerCase();
        return name.includes(q) || id.includes(q) || ownerEmail.includes(q) || ownerName.includes(q);
      });
    }
    return list;
  }, [tenants, search]);

  const paginatedTenants = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredTenants.slice(start, start + pageSize);
  }, [filteredTenants, currentPage, pageSize]);

  const formatDate = (iso?: string) => {
    if (!iso) return '—';
    try {
      const d = new Date(iso);
      return d.toLocaleDateString(vi ? 'vi-VN' : 'en-US', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  const getMonogram = (name?: string, email?: string) => {
    const text = (name || email || '?').trim();
    return text.charAt(0).toUpperCase();
  };

  // Define Columns for DataTable
  const columns: Column<TenantSummary>[] = [
    {
      key: 'name',
      header: vi ? 'Tên doanh nghiệp' : 'Organization name',
      render: (t) => (
        <div>
          <strong style={{ color: 'var(--text-main)', fontSize: 13 }}>{t.name}</strong>
          <div className="inline-code-row" style={{ marginTop: 2 }}>
            <code className="mono-tag">{t.id}</code>
            <button
              type="button"
              className="btn-icon"
              onClick={() => copyToClipboard(t.id, 'Tenant ID')}
              title={vi ? 'Sao chép Tenant ID' : 'Copy Tenant ID'}
              aria-label={vi ? 'Sao chép Tenant ID' : 'Copy Tenant ID'}
            >
              <IconCopy size={13} />
            </button>
          </div>
        </div>
      ),
    },
    {
      key: 'owner',
      header: vi ? 'Chủ sở hữu' : 'Owner',
      render: (t) => (
        <div className="card-header-left" style={{ gap: 8 }}>
          <div className="avatar-circle avatar-circle--sm avatar-circle--admin">
            {getMonogram(t.owner?.name, t.owner?.email ?? undefined)}
          </div>
          <div>
            <div style={{ fontSize: 13, color: 'var(--text-main)' }}>{formatUserIdentifier(t.owner, lang)}</div>
            {t.owner?.name && (
              <div className="form-hint" style={{ marginTop: 0 }}>{t.owner.name}</div>
            )}
          </div>
        </div>
      ),
    },
    {
      key: 'members',
      header: vi ? 'Thành viên' : 'Members',
      render: (t) => (
        <span className="badge badge-secondary">
          {t._count?.users || 1} {vi ? 'thành viên' : 'members'}
        </span>
      ),
    },
    {
      key: 'createdAt',
      header: vi ? 'Ngày tạo' : 'Created',
      render: (t) => (
        <span style={{ fontSize: 12, color: 'var(--text-dim)' }}>
          {formatDate(t.createdAt)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: vi ? 'Thao tác' : 'Actions',
      align: 'right',
      render: (t) => (
        <div className="app-actions-group">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setEditTarget(t)}
            title={vi ? 'Chỉnh sửa tên hoặc mô tả doanh nghiệp' : 'Edit tenant name or description'}
          >
            {vi ? 'Sửa' : 'Edit'}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setAuditTarget({ id: t.id, name: t.name })}
            title={vi ? 'Xem lịch sử nhật ký can thiệp' : 'View audit log'}
          >
            {vi ? 'Lịch sử' : 'History'}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => handleOpenTransfer(t)}
            title={vi ? 'Chuyển quyền cho thành viên hiện tại (bắt buộc nhập lý do)' : 'Transfer ownership (reason required)'}
          >
            {vi ? 'Chuyển Quyền' : 'Transfer'}
          </button>
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={() => setDeleteTarget(t)}
            title={vi ? 'Cho phép xóa khi còn thành viên; tất cả User.tenantId về null; bắt buộc nhập lý do' : 'Delete tenant with reason (detaches members)'}
          >
            {vi ? 'Xóa doanh nghiệp' : 'Delete organization'}
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="page-container">
      {/* Top Header & System-wide Audit Log button */}
      <div className="page-header">
        <div>
          <h1 className="page-title">
            {vi ? 'Tất cả doanh nghiệp' : 'All organizations'}
          </h1>
          <p className="page-subtitle">
            {vi
              ? 'Xem doanh nghiệp, chủ sở hữu và lịch sử thay đổi trong hệ thống.'
              : 'View organizations, owners, and change history across the system.'}
          </p>
        </div>

        <div className="card-header-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setAuditTarget({})}
            id="btn-view-global-audit-logs"
          >
            <IconFileText size={14} />
            <span>{vi ? 'Lịch sử thay đổi' : 'Change history'}</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={loadTenants}
            disabled={loading}
          >
            <IconRefresh size={14} style={{ animation: loading ? 'spin 1s linear infinite' : undefined }} />
            <span>{loading ? (vi ? 'Đang tải…' : 'Loading…') : (vi ? 'Làm mới' : 'Refresh')}</span>
          </button>
        </div>
      </div>

      {/* Filter / Search Bar */}
      <div className="table-toolbar">
        <div className="table-toolbar-left">
          <div className="search-box">
            <IconSearch size={14} />
            <input
              type="text"
              className="search-input"
              aria-label={vi ? 'Tìm doanh nghiệp' : 'Search organizations'}
              placeholder={vi ? 'Tìm theo tên doanh nghiệp, chủ sở hữu, ID…' : 'Search organization, owner, ID…'}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              id="input-admin-search-tenants"
            />
          </div>
        </div>

        <span className="results-count-badge">
          {vi
            ? `Hiển thị ${filteredTenants.length} doanh nghiệp`
            : `Showing ${filteredTenants.length} organizations`}
        </span>
      </div>

      {/* Error alert */}
      {error && (
        <div className="error-alert" role="alert" id="admin-tenants-error">
          <div className="error-alert-content">
            <IconAlertTriangle size={16} />
            <span>{error}</span>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={loadTenants}
            disabled={loading}
          >
            <IconRefresh size={13} />
            <span>{vi ? 'Thử lại' : 'Retry'}</span>
          </button>
        </div>
      )}

      {/* Tenants Table */}
      {error && tenants.length === 0 && !loading ? null : filteredTenants.length === 0 && !loading ? (
        <EmptyState
          title={vi ? 'Không tìm thấy doanh nghiệp nào' : 'No tenants found'}
          description={
            search
              ? (vi ? 'Không có doanh nghiệp nào khớp với từ khóa tìm kiếm.' : 'No tenants match your search filter.')
              : (vi ? 'Hệ thống hiện chưa có doanh nghiệp nào được tạo.' : 'No tenants have been created yet.')
          }
          icon={<IconBuilding size={26} />}
          action={
            search ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSearch('')}
              >
                {vi ? 'Xóa bộ lọc' : 'Clear filter'}
              </button>
            ) : undefined
          }
        />
      ) : (
        <DataTable
          columns={columns}
          data={paginatedTenants}
          keyExtractor={(t) => t.id}
          loading={loading}
          pagination={{
            currentPage,
            pageSize,
            totalItems: filteredTenants.length,
            onPageChange: setCurrentPage,
            onPageSizeChange: (newSize) => {
              setPageSize(newSize);
              setCurrentPage(1);
            },
          }}
        />
      )}

      {/* Audit Log Modal */}
      {auditTarget && (
        <TenantAuditModal
          tenantId={auditTarget.id}
          tenantName={auditTarget.name}
          isOpen={Boolean(auditTarget)}
          onClose={() => setAuditTarget(null)}
        />
      )}

      {/* Edit Tenant Modal (Admin Editing) */}
      {editTarget && (
        <EditTenantModal
          tenant={editTarget}
          isOpen={Boolean(editTarget)}
          onClose={() => setEditTarget(null)}
          onSuccess={() => {
            setEditTarget(null);
            loadTenants();
          }}
        />
      )}

      {/* Transfer Owner Modal (Admin Intervention) */}
      {transferTarget && (
        <TransferOwnerModal
          tenant={transferTarget}
          members={transferMembers}
          isSuperAdminIntervention={true}
          isOpen={Boolean(transferTarget)}
          onClose={() => setTransferTarget(null)}
          onSuccess={() => {
            setTransferTarget(null);
            loadTenants();
          }}
        />
      )}

      {/* Delete Tenant Modal (Admin Intervention) */}
      {deleteTarget && (
        <DeleteTenantModal
          tenant={deleteTarget}
          isSuperAdmin={true}
          isOpen={Boolean(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          onSuccess={() => {
            setDeleteTarget(null);
            loadTenants();
          }}
        />
      )}
    </div>
  );
};
