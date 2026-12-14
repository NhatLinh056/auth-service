import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../../../contexts/LanguageContext';
import { useToast } from '../../../contexts/ToastContext';
import { applicationsService } from '../../../services/applications.service';
import type { Application, ApplicationStatus } from '../../../types/application.types';
import { ConfirmDialog } from '../../common/ConfirmDialog';
import { IconAlertTriangle, IconCheck } from '../../common/Icons';

export interface AppSettingsSubTabProps {
  app: Application;
  onUpdateApp: (updated: Application) => void;
  onDeleteApp: (appId: string) => void;
}

export const AppSettingsSubTab: React.FC<AppSettingsSubTabProps> = ({
  app,
  onUpdateApp,
  onDeleteApp,
}) => {
  const { lang } = useLanguage();
  const { showToast } = useToast();
  const navigate = useNavigate();

  // Form states
  const [nameInput, setNameInput] = useState(app.name);
  const [statusInput, setStatusInput] = useState<ApplicationStatus>(app.status);
  const [redirectUrisInput, setRedirectUrisInput] = useState(
    (app.allowedRedirectUris || []).join('\n')
  );
  const [showToken, setShowToken] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Danger zone / Regenerate dialog states
  const [showRegenConfirm, setShowRegenConfirm] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Sync inputs if prop changes
  useEffect(() => {
    setNameInput(app.name);
    setStatusInput(app.status);
    setRedirectUrisInput((app.allowedRedirectUris || []).join('\n'));
  }, [app]);

  // Handle Save Settings
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameInput.trim()) {
      showToast(lang === 'vi' ? 'Tên ứng dụng không được để trống' : 'App name cannot be empty', 'error');
      return;
    }

    const uris = redirectUrisInput
      .split('\n')
      .map((u) => u.trim())
      .filter(Boolean);

    setIsSaving(true);
    try {
      const updated = await applicationsService.update(app.id, {
        name: nameInput.trim(),
        status: statusInput,
        allowedRedirectUris: uris,
      });

      onUpdateApp(updated);
      showToast(
        lang === 'vi' ? 'Đã lưu cấu hình ứng dụng thành công.' : 'Application settings saved successfully.',
        'success'
      );
    } catch (err: any) {
      showToast(err.message || 'Lỗi khi lưu cấu hình ứng dụng', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  // Handle Regenerate AppToken
  const handleConfirmRegenerate = async () => {
    setIsRegenerating(true);
    try {
      const res = await applicationsService.regenerateToken(app.id);
      onUpdateApp({
        ...app,
        appToken: res.appToken,
      });
      setShowRegenConfirm(false);
      setShowToken(true);
      showToast(
        lang === 'vi'
          ? 'Đã cấp AppToken mới. Hãy cập nhật APP_TOKEN trên backend ứng dụng để đăng nhập tiếp tục hoạt động.'
          : 'New AppToken issued. Update APP_TOKEN on your app backend to keep sign-in working.',
        'success'
      );
    } catch (err: any) {
      showToast(err.message || 'Lỗi khi sinh lại AppToken', 'error');
    } finally {
      setIsRegenerating(false);
    }
  };

  // Handle Delete Application
  const handleConfirmDelete = async () => {
    setIsDeleting(true);
    try {
      await applicationsService.delete(app.id);
      showToast(
        lang === 'vi' ? `Đã xóa vĩnh viễn ứng dụng "${app.name}".` : `Application "${app.name}" permanently deleted.`,
        'success'
      );
      setShowDeleteConfirm(false);
      onDeleteApp(app.id);
      navigate('/console/applications');
    } catch (err: any) {
      showToast(err.message || 'Lỗi khi xóa ứng dụng', 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const copyText = (text: string, label: string) => {
    if (!text) return;
    navigator.clipboard
      .writeText(text)
      .then(() => {
        showToast(
          lang === 'vi' ? `Đã sao chép ${label} vào clipboard.` : `${label} copied to clipboard.`,
          'success'
        );
      })
      .catch(() => {
        showToast(`Failed to copy ${label}`, 'error');
      });
  };

  return (
    <div id="app-view-settings" className="page-container card-stack" style={{ maxWidth: 780, margin: 0 }}>
      {/* 1. App Credentials Card (AppID + AppToken Unified Block) */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              {lang === 'vi' ? 'Khóa kết nối ứng dụng' : 'Application connection keys'}
            </h2>
            <p className="card-subtitle">
              {lang === 'vi'
                ? 'Backend ứng dụng dùng AppID và AppToken để kết nối Auth Service. Đây không phải Client ID/Secret của Google hoặc Facebook.'
                : 'Your app backend uses AppID and AppToken to connect to Auth Service. These are separate from Google or Facebook Client ID/Secret.'}
            </p>
          </div>
        </div>

        <div className="card-stack" style={{ gap: 16 }}>
          {/* 1. Application ID (AppID) */}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" htmlFor="display-app-id">
              Application ID (AppID)
            </label>
            <div className="field-copy-box">
              <span id="display-app-id" className="field-copy-value field-copy-value--accent">
                {app.appId}
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-xs"
                onClick={() => copyText(app.appId, 'AppID')}
              >
                {lang === 'vi' ? 'Sao chép' : 'Copy'}
              </button>
            </div>
            <div className="form-hint">
              {lang === 'vi'
                ? 'Mã định danh ứng dụng. Backend gửi mã này khi bắt đầu đăng nhập qua Auth Service.'
                : 'Your app identifier. The backend sends it when starting sign-in through Auth Service.'}
            </div>
          </div>

          {/* 2. App Token (X-App-Token) */}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <label className="form-label" htmlFor="app-settings-token" style={{ marginBottom: 0 }}>
                App Token (X-App-Token Header)
              </label>
              <span className={`badge ${app.appToken ? 'badge-success' : 'badge-neutral'}`}>
                {app.appToken && <IconCheck size={11} />}
                <span>
                  {app.appToken
                    ? (lang === 'vi' ? 'Đã cấp token' : 'Token issued')
                    : (lang === 'vi' ? 'Chưa có token' : 'No token')}
                </span>
              </span>
            </div>

            <div className="field-copy-box">
              <span
                id="app-settings-token"
                className={`field-copy-value ${showToken ? '' : 'field-copy-value--muted'}`}
              >
                {showToken ? (app.appToken || '—') : '••••••••••••••••••••••••••••••••••••••••••••••••'}
              </span>

              {app.appToken && (
                <>
                  <button
                    type="button"
                    className="btn btn-secondary btn-xs"
                    onClick={() => setShowToken(!showToken)}
                  >
                    {showToken ? (lang === 'vi' ? 'Ẩn' : 'Hide') : (lang === 'vi' ? 'Hiện' : 'Show')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-xs"
                    onClick={() => copyText(app.appToken || '', 'AppToken')}
                  >
                    {lang === 'vi' ? 'Sao chép' : 'Copy'}
                  </button>
                </>
              )}

              <button
                type="button"
                id="btn-regenerate-token"
                className="btn btn-warning btn-xs"
                onClick={() => setShowRegenConfirm(true)}
                disabled={isRegenerating}
              >
                {isRegenerating
                  ? (lang === 'vi' ? 'Đang tạo…' : 'Generating…')
                  : (lang === 'vi' ? 'Cấp lại Token' : 'Regenerate')}
              </button>
            </div>

            <div className="form-hint">
              {lang === 'vi'
                ? 'Chỉ lưu AppToken ở backend ứng dụng. Không đưa mã này vào giao diện hoặc mã JavaScript trình duyệt.'
                : 'Keep AppToken on your app backend. Never include it in browser JavaScript.'}
            </div>
          </div>
        </div>
      </div>

      {/* 2. Main Settings Card */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              {lang === 'vi' ? 'Cài đặt ứng dụng' : 'App settings'}
            </h2>
            <p className="card-subtitle">
              {lang === 'vi'
                ? 'Đổi tên, tạm ngừng đăng nhập hoặc khai báo URL quay về ứng dụng.'
                : 'Change the name, pause sign-in, or add your app return URLs.'}
            </p>
          </div>
        </div>

        <form onSubmit={handleSaveSettings} className="card-stack" style={{ gap: 16 }}>
          {/* App Name */}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" htmlFor="app-settings-name">
              {lang === 'vi' ? 'Tên ứng dụng' : 'App name'}
            </label>
            <input
              type="text"
              id="app-settings-name"
              className="form-control"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              required
              style={{ maxWidth: 420 }}
            />
          </div>

          {/* Status Dropdown */}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" htmlFor="app-settings-status">
              {lang === 'vi' ? 'Trạng thái ứng dụng' : 'App status'}
            </label>
            <select
              id="app-settings-status"
              className="form-control"
              value={statusInput}
              onChange={(e) => setStatusInput(e.target.value as ApplicationStatus)}
              style={{ maxWidth: 280 }}
            >
              <option value="ACTIVE">{lang === 'vi' ? 'Đang hoạt động' : 'Active'}</option>
              <option value="INACTIVE">{lang === 'vi' ? 'Tạm ngừng' : 'Paused'}</option>
            </select>
            <div className="form-hint">
              {lang === 'vi'
                ? 'Tạm ngừng sẽ chặn lượt đăng nhập mới vào ứng dụng này.'
                : 'Pausing blocks new sign-ins to this app.'}
            </div>
          </div>

          {/* Allowed Redirect URIs */}
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label" htmlFor="app-settings-redirect-uris">
              {lang === 'vi' ? 'URL quay về ứng dụng sau đăng nhập (mỗi dòng một URL)' : 'App return URLs after sign-in (one per line)'}
            </label>
            <textarea
              id="app-settings-redirect-uris"
              className="form-control form-control-mono"
              rows={3}
              value={redirectUrisInput}
              onChange={(e) => setRedirectUrisInput(e.target.value)}
              placeholder="https://your-app.example.com/auth/callback"
              style={{ maxWidth: 580 }}
            />
            <div className="form-hint">
              {lang === 'vi'
                ? 'URL thuộc ứng dụng của bạn, ví dụ https://your-app.example.com/auth/callback. Phải khớp chính xác URL callback mà backend ứng dụng sử dụng; đây không phải callback khai báo với Google/Meta.'
                : 'A URL on your app, such as https://your-app.example.com/auth/callback. It must exactly match your app backend callback, not the callback registered with Google/Meta.'}
            </div>
          </div>

          <div style={{ paddingTop: 4 }}>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={isSaving}
              aria-busy={isSaving}
              id="btn-save-app-settings"
            >
              {isSaving && <span className="btn-spinner" aria-hidden="true" />}
              <span>{isSaving ? (lang === 'vi' ? 'Đang lưu…' : 'Saving…') : (lang === 'vi' ? 'Lưu thay đổi' : 'Save changes')}</span>
            </button>
          </div>
        </form>
      </div>

      {/* 3. Danger Zone Card */}
      <div className="danger-zone">
        <div className="inline-code-row" style={{ gap: 8, marginBottom: 6, color: 'var(--danger)' }}>
          <IconAlertTriangle size={18} />
          <h3 className="card-title" style={{ color: 'var(--danger)' }}>
            {lang === 'vi' ? 'Xóa ứng dụng' : 'Delete app'}
          </h3>
        </div>

        <p className="card-subtitle" style={{ marginBottom: 16 }}>
          {lang === 'vi'
            ? 'Xóa ứng dụng sẽ xóa người dùng thuộc ứng dụng và cách đăng nhập đã cấu hình. Không thể hoàn tác.'
            : 'Deleting the app also removes its users and sign-in settings. This cannot be undone.'}
        </p>

        <button
          type="button"
          className="btn btn-danger btn-sm"
          onClick={() => setShowDeleteConfirm(true)}
          id="btn-delete-app"
        >
          {lang === 'vi' ? 'Xóa ứng dụng' : 'Delete app'}
        </button>
      </div>

      {/* Confirmation Dialogs */}
      <ConfirmDialog
        isOpen={showRegenConfirm}
        title={lang === 'vi' ? 'Cấp lại AppToken' : 'Regenerate AppToken'}
        message={
          lang === 'vi'
            ? `AppToken cũ của "${app.name}" sẽ ngừng hoạt động ngay. Hãy cập nhật APP_TOKEN trên backend ứng dụng sau khi cấp lại.`
            : `The current AppToken for "${app.name}" will stop working immediately. Update APP_TOKEN on your app backend after regenerating it.`
        }
        confirmText={lang === 'vi' ? 'Tạo lại Token' : 'Regenerate Token'}
        variant="warning"
        isLoading={isRegenerating}
        onConfirm={handleConfirmRegenerate}
        onClose={() => {
          if (!isRegenerating) setShowRegenConfirm(false);
        }}
      />

      <ConfirmDialog
        isOpen={showDeleteConfirm}
        title={lang === 'vi' ? 'Xác nhận xóa ứng dụng' : 'Confirm Delete Application'}
        message={
          lang === 'vi'
            ? `Xóa "${app.name}" cùng người dùng thuộc ứng dụng và các cách đăng nhập đã cấu hình? Không thể hoàn tác.`
            : `Delete "${app.name}", its app users, and sign-in settings? This cannot be undone.`
        }
        confirmText={lang === 'vi' ? 'Xóa ứng dụng' : 'Delete app'}
        variant="danger"
        isLoading={isDeleting}
        onConfirm={handleConfirmDelete}
        onClose={() => {
          if (!isDeleting) setShowDeleteConfirm(false);
        }}
      />
    </div>
  );
};
