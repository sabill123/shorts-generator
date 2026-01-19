/**
 * Login/Signup Page
 *
 * Provides authentication UI with two modes:
 * - Admin Login: Direct access to existing projects (no credentials needed)
 * - User Login/Signup: Full authentication with personal workspace
 */

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../stores/auth-store';
import { gradients, cx } from '../styles/glassmorphism';
import {
  Film,
  Mail,
  Lock,
  User,
  Eye,
  EyeOff,
  Loader2,
  Shield,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';

type AuthMode = 'login' | 'signup';

export function LoginPage() {
  const navigate = useNavigate();
  const { login, signup, loginAsAdmin, isLoading, error, clearError } = useAuthStore();

  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Handle admin login
  const handleAdminLogin = () => {
    loginAsAdmin();
    toast.success('관리자로 로그인했습니다.');
    navigate('/');
  };

  // Handle form submit
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearError();

    if (!email || !password) {
      toast.error('이메일과 비밀번호를 입력해주세요.');
      return;
    }

    if (mode === 'signup' && !name) {
      toast.error('이름을 입력해주세요.');
      return;
    }

    let success = false;

    if (mode === 'login') {
      success = await login({ email, password });
      if (success) {
        toast.success('로그인 성공!');
        navigate('/workspaces');
      }
    } else {
      success = await signup({ email, password, name });
      if (success) {
        toast.success('회원가입이 완료되었습니다!');
        navigate('/workspaces');
      }
    }
  };

  // Switch auth mode
  const toggleMode = () => {
    setMode(mode === 'login' ? 'signup' : 'login');
    clearError();
  };

  return (
    <div className={cx('min-h-screen flex', gradients.bgPrimary)}>
      {/* Left Panel - Branding */}
      <div className="hidden lg:flex lg:w-1/2 flex-col justify-between p-12 bg-gradient-to-br from-violet-900/40 via-indigo-900/30 to-[#09090b]">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-gradient-to-br from-violet-600 to-indigo-600 rounded-xl flex items-center justify-center shadow-lg shadow-violet-500/30">
              <Film className="w-7 h-7 text-white" />
            </div>
            <span className="font-bold text-2xl tracking-tight text-white">
              Make<span className="text-violet-400">Shorts</span>
            </span>
          </div>
        </div>

        <div className="space-y-8">
          <div className="space-y-4">
            <h1 className="text-4xl font-bold text-white leading-tight">
              AI로 만드는
              <br />
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-violet-400 to-indigo-400">
                숏폼 콘텐츠
              </span>
            </h1>
            <p className="text-lg text-zinc-400 max-w-md">
              주제만 입력하면 대본 작성부터 영상 편집까지.
              <br />
              AI가 당신의 쇼츠를 완성합니다.
            </p>
          </div>

          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3 text-zinc-300">
              <div className="w-10 h-10 rounded-full bg-violet-500/20 flex items-center justify-center">
                <Sparkles className="w-5 h-5 text-violet-400" />
              </div>
              <span>AI 기반 자동 영상 생성</span>
            </div>
            <div className="flex items-center gap-3 text-zinc-300">
              <div className="w-10 h-10 rounded-full bg-emerald-500/20 flex items-center justify-center">
                <Film className="w-5 h-5 text-emerald-400" />
              </div>
              <span>프로페셔널 영상 편집 도구</span>
            </div>
            <div className="flex items-center gap-3 text-zinc-300">
              <div className="w-10 h-10 rounded-full bg-blue-500/20 flex items-center justify-center">
                <User className="w-5 h-5 text-blue-400" />
              </div>
              <span>개인 워크스페이스 관리</span>
            </div>
          </div>
        </div>

        <div className="text-sm text-zinc-600">
          &copy; 2025 MakeShorts. All rights reserved.
        </div>
      </div>

      {/* Right Panel - Auth Form */}
      <div className="w-full lg:w-1/2 flex items-center justify-center p-8">
        <div className="w-full max-w-md space-y-8">
          {/* Mobile Logo */}
          <div className="lg:hidden flex items-center justify-center gap-3 mb-8">
            <div className="w-10 h-10 bg-gradient-to-br from-violet-600 to-indigo-600 rounded-lg flex items-center justify-center">
              <Film className="w-6 h-6 text-white" />
            </div>
            <span className="font-bold text-xl text-white">
              Make<span className="text-violet-400">Shorts</span>
            </span>
          </div>

          {/* Auth Header */}
          <div className="text-center">
            <h2 className="text-2xl font-bold text-white">
              {mode === 'login' ? '다시 오셨군요!' : '시작해볼까요?'}
            </h2>
            <p className="mt-2 text-zinc-500">
              {mode === 'login'
                ? '계정에 로그인하세요'
                : '새 계정을 만들어 시작하세요'}
            </p>
          </div>

          {/* Admin Login Button */}
          <button
            onClick={handleAdminLogin}
            className="w-full flex items-center justify-center gap-3 px-6 py-4 rounded-xl bg-gradient-to-r from-amber-500/10 to-orange-500/10 border border-amber-500/30 hover:border-amber-500/50 hover:from-amber-500/20 hover:to-orange-500/20 transition-all group"
          >
            <Shield className="w-5 h-5 text-amber-500" />
            <span className="font-medium text-amber-400 group-hover:text-amber-300">
              관리자로 로그인
            </span>
            <ArrowRight className="w-4 h-4 text-amber-500 group-hover:translate-x-1 transition-transform" />
          </button>

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-white/10" />
            </div>
            <div className="relative flex justify-center text-sm">
              <span className="px-4 bg-[#09090b] text-zinc-500">또는</span>
            </div>
          </div>

          {/* Auth Form */}
          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Name Field (signup only) */}
            {mode === 'signup' && (
              <div className="space-y-2">
                <label htmlFor="name" className="block text-sm font-medium text-zinc-300">
                  이름
                </label>
                <div className="relative">
                  <User className="w-5 h-5 text-zinc-500 absolute left-4 top-1/2 -translate-y-1/2" />
                  <input
                    id="name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="홍길동"
                    className="w-full bg-[#18181b] border border-white/10 rounded-xl py-3.5 pl-12 pr-4 text-white placeholder:text-zinc-600 focus:outline-none focus:border-violet-500/50 focus:bg-[#1f1f22] transition-all"
                  />
                </div>
              </div>
            )}

            {/* Email Field */}
            <div className="space-y-2">
              <label htmlFor="email" className="block text-sm font-medium text-zinc-300">
                이메일
              </label>
              <div className="relative">
                <Mail className="w-5 h-5 text-zinc-500 absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="email@example.com"
                  className="w-full bg-[#18181b] border border-white/10 rounded-xl py-3.5 pl-12 pr-4 text-white placeholder:text-zinc-600 focus:outline-none focus:border-violet-500/50 focus:bg-[#1f1f22] transition-all"
                />
              </div>
            </div>

            {/* Password Field */}
            <div className="space-y-2">
              <label htmlFor="password" className="block text-sm font-medium text-zinc-300">
                비밀번호
              </label>
              <div className="relative">
                <Lock className="w-5 h-5 text-zinc-500 absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-[#18181b] border border-white/10 rounded-xl py-3.5 pl-12 pr-12 text-white placeholder:text-zinc-600 focus:outline-none focus:border-violet-500/50 focus:bg-[#1f1f22] transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 transition-colors"
                >
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>

            {/* Error Message */}
            {error && (
              <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 text-sm">
                {error}
              </div>
            )}

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-3.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white font-semibold shadow-lg shadow-violet-500/25 hover:shadow-violet-500/40 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  처리 중...
                </>
              ) : mode === 'login' ? (
                '로그인'
              ) : (
                '회원가입'
              )}
            </button>
          </form>

          {/* Toggle Mode */}
          <div className="text-center">
            <p className="text-zinc-500">
              {mode === 'login' ? '계정이 없으신가요?' : '이미 계정이 있으신가요?'}
              <button
                onClick={toggleMode}
                className="ml-2 text-violet-400 hover:text-violet-300 font-medium transition-colors"
              >
                {mode === 'login' ? '회원가입' : '로그인'}
              </button>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
