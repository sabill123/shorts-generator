/**
 * SettingsPage - 사용자 설정 페이지
 *
 * 기능:
 * - 프로필 관리 (이름, 이메일)
 * - 비밀번호 변경
 * - 기본 설정 (테마, 언어)
 * - 내보내기 설정 (기본 해상도, 포맷)
 * - 계정 관리 (로그아웃, 계정 삭제)
 */

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  User,
  Lock,
  Palette,
  Film,
  Bell,
  Shield,
  Trash2,
  Save,
  Check,
  Monitor,
  Moon,
  Sun,
  LogOut,
} from 'lucide-react';
import { useAuthStore } from '../stores/auth-store';
import { gradients, cx } from '../styles/glassmorphism';
import { cn } from '../lib/utils';
import { toast } from 'sonner';

type SettingsSection = 'profile' | 'security' | 'appearance' | 'export' | 'notifications' | 'account';

export function SettingsPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const isAdmin = useAuthStore((s) => s.isAdmin);
  const logout = useAuthStore((s) => s.logout);

  const [activeSection, setActiveSection] = useState<SettingsSection>('profile');
  const [isSaving, setIsSaving] = useState(false);

  // 프로필 상태
  const [profileForm, setProfileForm] = useState({
    name: user?.name || '',
    email: user?.email || '',
  });

  // 보안 상태
  const [securityForm, setSecurityForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });

  // 외관 설정
  const [appearanceSettings, setAppearanceSettings] = useState({
    theme: 'dark' as 'dark' | 'light' | 'system',
    language: 'ko' as 'ko' | 'en',
  });

  // 내보내기 설정
  const [exportSettings, setExportSettings] = useState({
    defaultResolution: '1080p' as '720p' | '1080p' | '4k',
    defaultFormat: 'mp4' as 'mp4' | 'webm' | 'mov',
    defaultFps: 30 as 24 | 30 | 60,
  });

  // 알림 설정
  const [notificationSettings, setNotificationSettings] = useState({
    emailNotifications: true,
    exportComplete: true,
    weeklyDigest: false,
  });

  const handleSaveProfile = async () => {
    setIsSaving(true);
    try {
      // TODO: API 호출로 프로필 업데이트
      await new Promise((resolve) => setTimeout(resolve, 500));
      toast.success('프로필이 저장되었습니다');
    } catch {
      toast.error('저장 실패');
    } finally {
      setIsSaving(false);
    }
  };

  const handleChangePassword = async () => {
    if (securityForm.newPassword !== securityForm.confirmPassword) {
      toast.error('새 비밀번호가 일치하지 않습니다');
      return;
    }
    if (securityForm.newPassword.length < 8) {
      toast.error('비밀번호는 8자 이상이어야 합니다');
      return;
    }

    setIsSaving(true);
    try {
      // TODO: API 호출로 비밀번호 변경
      await new Promise((resolve) => setTimeout(resolve, 500));
      toast.success('비밀번호가 변경되었습니다');
      setSecurityForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch {
      toast.error('비밀번호 변경 실패');
    } finally {
      setIsSaving(false);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const handleDeleteAccount = () => {
    // TODO: 계정 삭제 확인 모달
    toast.error('계정 삭제 기능은 아직 준비 중입니다');
  };

  const menuItems: { id: SettingsSection; icon: React.ElementType; label: string; description: string }[] = [
    { id: 'profile', icon: User, label: '프로필', description: '이름, 이메일 관리' },
    { id: 'security', icon: Lock, label: '보안', description: '비밀번호 변경' },
    { id: 'appearance', icon: Palette, label: '외관', description: '테마, 언어 설정' },
    { id: 'export', icon: Film, label: '내보내기', description: '기본 출력 설정' },
    { id: 'notifications', icon: Bell, label: '알림', description: '이메일 알림 설정' },
    { id: 'account', icon: Shield, label: '계정', description: '계정 관리' },
  ];

  return (
    <div className={cx('min-h-screen text-white font-sans', gradients.bgPrimary)}>
      {/* 헤더 */}
      <header className="h-16 border-b border-white/5 bg-[#09090b]/80 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-6xl mx-auto h-full flex items-center justify-between px-6">
          <div className="flex items-center gap-4">
            <button
              onClick={() => navigate(-1)}
              className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-white/5 transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="text-lg font-semibold">설정</h1>
          </div>

          {isAdmin && (
            <span className="px-2 py-1 text-xs font-bold bg-amber-500/20 text-amber-400 rounded">
              관리자 모드
            </span>
          )}
        </div>
      </header>

      <main className="max-w-6xl mx-auto py-8 px-6">
        <div className="flex gap-8">
          {/* 사이드바 메뉴 */}
          <nav className="w-64 flex-shrink-0">
            <div className="sticky top-24 space-y-1">
              {menuItems.map((item) => (
                <button
                  key={item.id}
                  onClick={() => setActiveSection(item.id)}
                  className={cn(
                    'w-full flex items-center gap-3 px-4 py-3 rounded-lg text-left transition-colors',
                    activeSection === item.id
                      ? 'bg-violet-500/10 text-violet-400 border border-violet-500/20'
                      : 'text-zinc-400 hover:text-white hover:bg-white/5'
                  )}
                >
                  <item.icon className="w-5 h-5" />
                  <div>
                    <p className="text-sm font-medium">{item.label}</p>
                    <p className="text-xs text-zinc-600">{item.description}</p>
                  </div>
                </button>
              ))}
            </div>
          </nav>

          {/* 콘텐츠 영역 */}
          <div className="flex-1 min-w-0">
            <motion.div
              key={activeSection}
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.2 }}
            >
              {/* 프로필 섹션 */}
              {activeSection === 'profile' && (
                <SettingsCard title="프로필 정보" description="계정의 기본 정보를 관리합니다">
                  <div className="space-y-6">
                    <div className="flex items-center gap-6">
                      <div className="w-20 h-20 rounded-full bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center text-2xl font-bold">
                        {user?.name?.charAt(0) || 'U'}
                      </div>
                      <div>
                        <button className="px-4 py-2 text-sm font-medium bg-white/5 border border-white/10 rounded-lg hover:bg-white/10 transition-colors">
                          이미지 변경
                        </button>
                        <p className="text-xs text-zinc-500 mt-2">JPG, PNG 최대 2MB</p>
                      </div>
                    </div>

                    <div className="grid gap-4">
                      <FormField
                        label="이름"
                        value={profileForm.name}
                        onChange={(value) => setProfileForm((prev) => ({ ...prev, name: value }))}
                        placeholder="이름을 입력하세요"
                      />
                      <FormField
                        label="이메일"
                        type="email"
                        value={profileForm.email}
                        onChange={(value) => setProfileForm((prev) => ({ ...prev, email: value }))}
                        placeholder="이메일을 입력하세요"
                        disabled={isAdmin}
                      />
                    </div>

                    <div className="flex justify-end">
                      <SaveButton onClick={handleSaveProfile} loading={isSaving} />
                    </div>
                  </div>
                </SettingsCard>
              )}

              {/* 보안 섹션 */}
              {activeSection === 'security' && (
                <SettingsCard title="비밀번호 변경" description="계정 보안을 위해 정기적으로 비밀번호를 변경하세요">
                  {isAdmin ? (
                    <div className="py-8 text-center">
                      <Shield className="w-12 h-12 text-amber-500 mx-auto mb-4" />
                      <p className="text-zinc-400">관리자 모드에서는 비밀번호를 변경할 수 없습니다</p>
                    </div>
                  ) : (
                    <div className="space-y-6">
                      <div className="grid gap-4">
                        <FormField
                          label="현재 비밀번호"
                          type="password"
                          value={securityForm.currentPassword}
                          onChange={(value) => setSecurityForm((prev) => ({ ...prev, currentPassword: value }))}
                          placeholder="현재 비밀번호를 입력하세요"
                        />
                        <FormField
                          label="새 비밀번호"
                          type="password"
                          value={securityForm.newPassword}
                          onChange={(value) => setSecurityForm((prev) => ({ ...prev, newPassword: value }))}
                          placeholder="새 비밀번호를 입력하세요"
                        />
                        <FormField
                          label="새 비밀번호 확인"
                          type="password"
                          value={securityForm.confirmPassword}
                          onChange={(value) => setSecurityForm((prev) => ({ ...prev, confirmPassword: value }))}
                          placeholder="새 비밀번호를 다시 입력하세요"
                        />
                      </div>

                      <div className="flex justify-end">
                        <SaveButton label="비밀번호 변경" onClick={handleChangePassword} loading={isSaving} />
                      </div>
                    </div>
                  )}
                </SettingsCard>
              )}

              {/* 외관 섹션 */}
              {activeSection === 'appearance' && (
                <SettingsCard title="외관 설정" description="테마와 언어를 설정합니다">
                  <div className="space-y-6">
                    {/* 테마 선택 */}
                    <div>
                      <label className="text-sm font-medium text-zinc-300 mb-3 block">테마</label>
                      <div className="grid grid-cols-3 gap-3">
                        {[
                          { id: 'dark', icon: Moon, label: '다크' },
                          { id: 'light', icon: Sun, label: '라이트' },
                          { id: 'system', icon: Monitor, label: '시스템' },
                        ].map((theme) => (
                          <button
                            key={theme.id}
                            onClick={() => setAppearanceSettings((prev) => ({ ...prev, theme: theme.id as any }))}
                            className={cn(
                              'flex flex-col items-center gap-2 p-4 rounded-lg border transition-colors',
                              appearanceSettings.theme === theme.id
                                ? 'bg-violet-500/10 border-violet-500/50 text-violet-400'
                                : 'bg-white/5 border-white/10 text-zinc-400 hover:border-white/20'
                            )}
                          >
                            <theme.icon className="w-6 h-6" />
                            <span className="text-sm">{theme.label}</span>
                            {appearanceSettings.theme === theme.id && (
                              <Check className="w-4 h-4 text-violet-400" />
                            )}
                          </button>
                        ))}
                      </div>
                      <p className="text-xs text-zinc-500 mt-2">* 라이트 테마는 준비 중입니다</p>
                    </div>

                    {/* 언어 선택 */}
                    <div>
                      <label className="text-sm font-medium text-zinc-300 mb-3 block">언어</label>
                      <div className="grid grid-cols-2 gap-3">
                        {[
                          { id: 'ko', label: '한국어', flag: '🇰🇷' },
                          { id: 'en', label: 'English', flag: '🇺🇸' },
                        ].map((lang) => (
                          <button
                            key={lang.id}
                            onClick={() => setAppearanceSettings((prev) => ({ ...prev, language: lang.id as any }))}
                            className={cn(
                              'flex items-center gap-3 p-4 rounded-lg border transition-colors',
                              appearanceSettings.language === lang.id
                                ? 'bg-violet-500/10 border-violet-500/50 text-violet-400'
                                : 'bg-white/5 border-white/10 text-zinc-400 hover:border-white/20'
                            )}
                          >
                            <span className="text-2xl">{lang.flag}</span>
                            <span className="text-sm font-medium">{lang.label}</span>
                            {appearanceSettings.language === lang.id && (
                              <Check className="w-4 h-4 text-violet-400 ml-auto" />
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </SettingsCard>
              )}

              {/* 내보내기 섹션 */}
              {activeSection === 'export' && (
                <SettingsCard title="내보내기 기본 설정" description="비디오 내보내기 시 기본 옵션을 설정합니다">
                  <div className="space-y-6">
                    <SelectField
                      label="기본 해상도"
                      value={exportSettings.defaultResolution}
                      onChange={(value) => setExportSettings((prev) => ({ ...prev, defaultResolution: value as any }))}
                      options={[
                        { value: '720p', label: '720p (HD)' },
                        { value: '1080p', label: '1080p (Full HD)' },
                        { value: '4k', label: '4K (Ultra HD)' },
                      ]}
                    />

                    <SelectField
                      label="기본 포맷"
                      value={exportSettings.defaultFormat}
                      onChange={(value) => setExportSettings((prev) => ({ ...prev, defaultFormat: value as any }))}
                      options={[
                        { value: 'mp4', label: 'MP4 (권장)' },
                        { value: 'webm', label: 'WebM' },
                        { value: 'mov', label: 'MOV (Apple)' },
                      ]}
                    />

                    <SelectField
                      label="기본 프레임레이트"
                      value={String(exportSettings.defaultFps)}
                      onChange={(value) => setExportSettings((prev) => ({ ...prev, defaultFps: Number(value) as any }))}
                      options={[
                        { value: '24', label: '24 fps (영화)' },
                        { value: '30', label: '30 fps (표준)' },
                        { value: '60', label: '60 fps (부드러움)' },
                      ]}
                    />

                    <div className="flex justify-end">
                      <SaveButton onClick={() => toast.success('설정이 저장되었습니다')} loading={isSaving} />
                    </div>
                  </div>
                </SettingsCard>
              )}

              {/* 알림 섹션 */}
              {activeSection === 'notifications' && (
                <SettingsCard title="알림 설정" description="이메일 알림을 관리합니다">
                  <div className="space-y-4">
                    <ToggleField
                      label="이메일 알림"
                      description="중요한 업데이트와 공지사항을 이메일로 받습니다"
                      checked={notificationSettings.emailNotifications}
                      onChange={(checked) =>
                        setNotificationSettings((prev) => ({ ...prev, emailNotifications: checked }))
                      }
                    />

                    <ToggleField
                      label="내보내기 완료 알림"
                      description="비디오 내보내기가 완료되면 알림을 받습니다"
                      checked={notificationSettings.exportComplete}
                      onChange={(checked) =>
                        setNotificationSettings((prev) => ({ ...prev, exportComplete: checked }))
                      }
                    />

                    <ToggleField
                      label="주간 요약"
                      description="매주 프로젝트 활동 요약을 받습니다"
                      checked={notificationSettings.weeklyDigest}
                      onChange={(checked) =>
                        setNotificationSettings((prev) => ({ ...prev, weeklyDigest: checked }))
                      }
                    />

                    <div className="flex justify-end pt-4">
                      <SaveButton onClick={() => toast.success('설정이 저장되었습니다')} loading={isSaving} />
                    </div>
                  </div>
                </SettingsCard>
              )}

              {/* 계정 섹션 */}
              {activeSection === 'account' && (
                <div className="space-y-6">
                  <SettingsCard title="로그아웃" description="현재 기기에서 로그아웃합니다">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm text-zinc-300">다른 기기에서 다시 로그인할 수 있습니다</p>
                      </div>
                      <button
                        onClick={handleLogout}
                        className="flex items-center gap-2 px-4 py-2 rounded-lg bg-white/5 border border-white/10 text-zinc-300 hover:bg-white/10 transition-colors"
                      >
                        <LogOut className="w-4 h-4" />
                        로그아웃
                      </button>
                    </div>
                  </SettingsCard>

                  {!isAdmin && (
                    <SettingsCard
                      title="계정 삭제"
                      description="계정을 영구적으로 삭제합니다"
                      danger
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-sm text-red-400/80">
                            이 작업은 되돌릴 수 없습니다. 모든 프로젝트와 데이터가 삭제됩니다.
                          </p>
                        </div>
                        <button
                          onClick={handleDeleteAccount}
                          className="flex items-center gap-2 px-4 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 hover:bg-red-500/20 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                          계정 삭제
                        </button>
                      </div>
                    </SettingsCard>
                  )}
                </div>
              )}
            </motion.div>
          </div>
        </div>
      </main>
    </div>
  );
}

// ============================================
// Sub Components
// ============================================

function SettingsCard({
  title,
  description,
  children,
  danger,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
  danger?: boolean;
}) {
  return (
    <div
      className={cn(
        'bg-[#18181b] border rounded-xl p-6',
        danger ? 'border-red-500/20' : 'border-white/5'
      )}
    >
      <div className="mb-6">
        <h2 className={cn('text-lg font-semibold', danger ? 'text-red-400' : 'text-white')}>
          {title}
        </h2>
        <p className="text-sm text-zinc-500 mt-1">{description}</p>
      </div>
      {children}
    </div>
  );
}

function FormField({
  label,
  type = 'text',
  value,
  onChange,
  placeholder,
  disabled,
}: {
  label: string;
  type?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  return (
    <div>
      <label className="text-sm font-medium text-zinc-300 mb-2 block">{label}</label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        className={cn(
          'w-full px-4 py-2.5 bg-white/5 border border-white/10 rounded-lg text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-violet-500/50 transition-colors',
          disabled && 'opacity-50 cursor-not-allowed'
        )}
      />
    </div>
  );
}

function SelectField({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <div>
      <label className="text-sm font-medium text-zinc-300 mb-2 block">{label}</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-4 py-2.5 bg-white/5 border border-white/10 rounded-lg text-sm text-white focus:outline-none focus:border-violet-500/50 transition-colors appearance-none cursor-pointer"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value} className="bg-[#18181b]">
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function ToggleField({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between py-3 border-b border-white/5 last:border-0">
      <div>
        <p className="text-sm font-medium text-zinc-300">{label}</p>
        <p className="text-xs text-zinc-500">{description}</p>
      </div>
      <button
        onClick={() => onChange(!checked)}
        className={cn(
          'relative w-11 h-6 rounded-full transition-colors',
          checked ? 'bg-violet-600' : 'bg-white/10'
        )}
      >
        <span
          className={cn(
            'absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform',
            checked && 'translate-x-5'
          )}
        />
      </button>
    </div>
  );
}

function SaveButton({
  label = '저장',
  onClick,
  loading,
}: {
  label?: string;
  onClick: () => void;
  loading?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={loading}
      className="flex items-center gap-2 px-5 py-2.5 bg-violet-600 hover:bg-violet-500 rounded-lg text-sm font-medium text-white transition-colors disabled:opacity-50"
    >
      {loading ? (
        <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
      ) : (
        <Save className="w-4 h-4" />
      )}
      {label}
    </button>
  );
}
