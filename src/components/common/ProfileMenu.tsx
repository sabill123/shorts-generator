/**
 * ProfileMenu - 프로필 드롭다운 메뉴
 *
 * 기능:
 * - 사용자 정보 표시
 * - 설정 페이지 이동
 * - 로그아웃
 */

import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  User,
  Settings,
  LogOut,
  Shield,
  ChevronRight,
  FolderKanban,
  HelpCircle,
  Keyboard,
} from 'lucide-react';
import { useAuthStore } from '../../stores/auth-store';
import { cn } from '../../lib/utils';

interface ProfileMenuProps {
  className?: string;
}

export function ProfileMenu({ className }: ProfileMenuProps) {
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const user = useAuthStore((s) => s.user);
  const isAdmin = useAuthStore((s) => s.isAdmin);
  const logout = useAuthStore((s) => s.logout);

  // 외부 클릭 시 메뉴 닫기
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const handleLogout = () => {
    logout();
    setIsOpen(false);
    navigate('/login');
  };

  const handleSettings = () => {
    setIsOpen(false);
    navigate('/settings');
  };

  const handleWorkspaces = () => {
    setIsOpen(false);
    navigate('/workspaces');
  };

  // 사용자 이니셜 생성
  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  return (
    <div ref={menuRef} className={cn('relative', className)}>
      {/* 프로필 버튼 */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={cn(
          'w-9 h-9 rounded-full flex items-center justify-center text-sm font-medium transition-all',
          isAdmin
            ? 'bg-gradient-to-br from-amber-500 to-orange-600 text-white ring-2 ring-amber-500/30'
            : 'bg-gradient-to-br from-violet-500 to-purple-600 text-white ring-2 ring-violet-500/30',
          'hover:ring-4 cursor-pointer'
        )}
        title={user?.name || '프로필'}
      >
        {user?.name ? getInitials(user.name) : <User className="w-4 h-4" />}
      </button>

      {/* 드롭다운 메뉴 */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ duration: 0.15 }}
            className="absolute right-0 top-full mt-2 w-72 z-[200]"
          >
            <div className="bg-[#18181b] border border-white/10 rounded-xl shadow-2xl shadow-black/50 overflow-hidden">
              {/* 사용자 정보 */}
              <div className="p-4 border-b border-white/5">
                <div className="flex items-center gap-3">
                  <div
                    className={cn(
                      'w-12 h-12 rounded-full flex items-center justify-center text-lg font-semibold',
                      isAdmin
                        ? 'bg-gradient-to-br from-amber-500 to-orange-600 text-white'
                        : 'bg-gradient-to-br from-violet-500 to-purple-600 text-white'
                    )}
                  >
                    {user?.name ? getInitials(user.name) : <User className="w-5 h-5" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-white truncate">
                        {user?.name || '게스트'}
                      </p>
                      {isAdmin && (
                        <span className="px-1.5 py-0.5 text-[10px] font-bold bg-amber-500/20 text-amber-400 rounded">
                          ADMIN
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-500 truncate">
                      {user?.email || 'guest@example.com'}
                    </p>
                  </div>
                </div>
              </div>

              {/* 메뉴 아이템들 */}
              <div className="py-2">
                {!isAdmin && (
                  <MenuItem
                    icon={FolderKanban}
                    label="내 워크스페이스"
                    onClick={handleWorkspaces}
                  />
                )}

                <MenuItem
                  icon={Settings}
                  label="설정"
                  onClick={handleSettings}
                  showArrow
                />

                <MenuItem
                  icon={Keyboard}
                  label="단축키"
                  shortcut="?"
                  onClick={() => {
                    setIsOpen(false);
                    // TODO: 단축키 모달 열기
                  }}
                />

                <MenuItem
                  icon={HelpCircle}
                  label="도움말"
                  onClick={() => {
                    setIsOpen(false);
                    window.open('https://docs.makeshorts.ai', '_blank');
                  }}
                />

                {isAdmin && (
                  <>
                    <div className="h-px bg-white/5 my-2 mx-3" />
                    <MenuItem
                      icon={Shield}
                      label="관리자 모드"
                      description="모든 프로젝트에 접근 가능"
                      disabled
                    />
                  </>
                )}
              </div>

              {/* 로그아웃 버튼 */}
              <div className="p-2 border-t border-white/5">
                <button
                  onClick={handleLogout}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-red-400 hover:bg-red-500/10 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  <span className="text-sm font-medium">로그아웃</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// 메뉴 아이템 컴포넌트
function MenuItem({
  icon: Icon,
  label,
  description,
  shortcut,
  onClick,
  showArrow,
  disabled,
}: {
  icon: React.ElementType;
  label: string;
  description?: string;
  shortcut?: string;
  onClick?: () => void;
  showArrow?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'w-full flex items-center gap-3 px-3 py-2 mx-2 rounded-lg transition-colors',
        disabled
          ? 'text-zinc-600 cursor-default'
          : 'text-zinc-300 hover:bg-white/5 hover:text-white'
      )}
      style={{ width: 'calc(100% - 16px)' }}
    >
      <Icon className={cn('w-4 h-4 flex-shrink-0', disabled ? 'text-zinc-600' : 'text-zinc-500')} />
      <div className="flex-1 text-left">
        <p className="text-sm">{label}</p>
        {description && (
          <p className="text-xs text-zinc-600">{description}</p>
        )}
      </div>
      {shortcut && (
        <kbd className="px-1.5 py-0.5 text-[10px] text-zinc-500 bg-white/5 border border-white/10 rounded">
          {shortcut}
        </kbd>
      )}
      {showArrow && <ChevronRight className="w-4 h-4 text-zinc-600" />}
    </button>
  );
}
