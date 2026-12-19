'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useSession, signOut } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Button, buttonVariants } from '@/components/ui/button';
import { User, Globe, LogOut, Camera, Download, Trash2, Settings as SettingsIcon, BarChart3 } from 'lucide-react';
import { useConfirmDialog } from '@/components/ui/confirm-dialog';
import { USER_LIMITS } from '@/lib/constants';
import { invalidatePrivateImages } from '@/hooks/private-image-session';
import { useTranslation } from '@/hooks/use-translation';

// 临时内联组件定义，避免导入问题
const Card = ({ children, className = '', ...props }: any) => (
  <div className={`rounded-lg border bg-white shadow-sm ${className}`} {...props}>
    {children}
  </div>
);

const CardHeader = ({ children, className = '', ...props }: any) => (
  <div className={`flex flex-col space-y-1.5 p-6 ${className}`} {...props}>
    {children}
  </div>
);

const CardTitle = ({ children, className = '', ...props }: any) => (
  <h3 className={`text-2xl font-semibold leading-none tracking-tight ${className}`} {...props}>
    {children}
  </h3>
);

const CardDescription = ({ children, className = '', ...props }: any) => (
  <p className={`text-sm text-gray-600 ${className}`} {...props}>
    {children}
  </p>
);

const CardContent = ({ children, className = '', ...props }: any) => (
  <div className={`p-6 pt-0 ${className}`} {...props}>
    {children}
  </div>
);

const Avatar = ({ children, className = '', ...props }: any) => (
  <div className={`relative flex h-10 w-10 shrink-0 overflow-hidden rounded-full ${className}`} {...props}>
    {children}
  </div>
);

const AvatarImage = ({ src, alt, className = '', ...props }: any) => {
  // 如果src为空字符串、null或undefined，则不渲染img元素
  if (!src) {
    return null;
  }
  return (
    <img src={src} alt={alt} className={`aspect-square h-full w-full object-cover ${className}`} {...props} />
  );
};

const AvatarFallback = ({ children, className = '', ...props }: any) => (
  <div className={`flex h-full w-full items-center justify-center rounded-full bg-gray-100 text-sm font-medium ${className}`} {...props}>
    {children}
  </div>
);

const Badge = ({ children, variant = 'default', className = '', ...props }: any) => {
  const variantClasses: { [key: string]: string } = {
    default: 'bg-blue-500 text-white',
    secondary: 'bg-gray-100 text-gray-800',
    outline: 'border border-gray-300 text-gray-700'
  };
  const variantClass = variantClasses[variant] || variantClasses.default;
  return (
    <div className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${variantClass} ${className}`} {...props}>
      {children}
    </div>
  );
};

const Separator = ({ className = '', ...props }: any) => (
  <div className={`h-[1px] w-full bg-gray-200 ${className}`} {...props} />
);

interface UserStats {
  totalImages: number;
  dailyUsage: number;
  dailyLimit: number;
}

interface UserProvider {
  provider: string;
}

export default function SettingsPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const { t, locale, setLocale, isHydrated } = useTranslation();
  const [userStats, setUserStats] = useState<UserStats>({
    totalImages: 0,
    dailyUsage: 0,
    dailyLimit: USER_LIMITS.DAILY_GENERATION_LIMIT
  });
  const [userProvider, setUserProvider] = useState<string>('');
  const [authorizedAdminUserId, setAuthorizedAdminUserId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const { showConfirm, ConfirmDialog } = useConfirmDialog();
  const adminAccessAbortRef = useRef<AbortController | null>(null);
  const adminAccessRequestIdRef = useRef(0);

  const rawSessionUserId = (session?.user as { id?: unknown } | undefined)?.id;
  const sessionUserId =
    status === 'authenticated' &&
    typeof rawSessionUserId === 'string' &&
    rawSessionUserId.trim().length > 0
      ? rawSessionUserId.trim()
      : null;

  const currentSessionUserIdRef = useRef<string | null>(sessionUserId);
  currentSessionUserIdRef.current = sessionUserId;

  const canViewAdminStats =
    status === 'authenticated' &&
    sessionUserId !== null &&
    authorizedAdminUserId === sessionUserId;

  const checkAdminAccess = useCallback(async (expectedUserId: string) => {
    if (adminAccessAbortRef.current) {
      adminAccessAbortRef.current.abort();
      adminAccessAbortRef.current = null;
    }

    const controller = new AbortController();
    adminAccessAbortRef.current = controller;
    const requestId = ++adminAccessRequestIdRef.current;

    setAuthorizedAdminUserId(null);

    try {
      const response = await fetch('/api/admin/access', {
        method: 'GET',
        cache: 'no-store',
        credentials: 'same-origin',
        signal: controller.signal,
      });

      if (
        controller.signal.aborted ||
        requestId !== adminAccessRequestIdRef.current ||
        currentSessionUserIdRef.current !== expectedUserId
      ) {
        return;
      }

      setAuthorizedAdminUserId(response.status === 204 ? expectedUserId : null);
    } catch {
      if (
        controller.signal.aborted ||
        requestId !== adminAccessRequestIdRef.current ||
        currentSessionUserIdRef.current !== expectedUserId
      ) {
        return;
      }
      setAuthorizedAdminUserId(null);
    } finally {
      if (adminAccessAbortRef.current === controller) {
        adminAccessAbortRef.current = null;
      }
    }
  }, []);

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push('/');
      return;
    }

    if (session?.user) {
      fetchUserStats();
      fetchUserProvider();
    }
  }, [session, status, router]);

  useEffect(() => {
    if (status !== 'authenticated' || !sessionUserId) {
      adminAccessRequestIdRef.current += 1;
      if (adminAccessAbortRef.current) {
        adminAccessAbortRef.current.abort();
        adminAccessAbortRef.current = null;
      }
      setAuthorizedAdminUserId(null);
      return;
    }

    void checkAdminAccess(sessionUserId);

    return () => {
      adminAccessRequestIdRef.current += 1;
      if (adminAccessAbortRef.current) {
        adminAccessAbortRef.current.abort();
        adminAccessAbortRef.current = null;
      }
    };
  }, [status, sessionUserId, checkAdminAccess]);

  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) {
        return;
      }
      if (status === 'authenticated' && sessionUserId) {
        void checkAdminAccess(sessionUserId);
      } else {
        adminAccessRequestIdRef.current += 1;
        if (adminAccessAbortRef.current) {
          adminAccessAbortRef.current.abort();
          adminAccessAbortRef.current = null;
        }
        setAuthorizedAdminUserId(null);
      }
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => {
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, [status, sessionUserId, checkAdminAccess]);

  const fetchUserStats = async () => {
    try {
      const response = await fetch('/api/user/stats');
      if (response.ok) {
        const stats = await response.json();
        setUserStats(stats);
      }
    } catch (error) {
      console.error('Failed to fetch user stats:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchUserProvider = async () => {
    try {
      const response = await fetch('/api/user/provider');
      if (response.ok) {
        const data = await response.json();
        setUserProvider(data.provider);
      }
    } catch (error) {
      console.error('Failed to fetch user provider:', error);
    }
  };

  const handleSignOut = async () => {
    invalidatePrivateImages('signout');
    await signOut({ callbackUrl: '/' });
  };

  const handleDeleteAccount = async () => {
    showConfirm({
      title: t('settings.confirmDelete'),
      message: t('settings.deleteWarning'),
      confirmText: t('settings.deleteAccount'),
      cancelText: t('ui.cancel'),
      variant: "destructive",
      onConfirm: async () => {
        try {
          const response = await fetch('/api/user/delete', {
            method: 'DELETE',
          });
          
          if (!response.ok) {
            alert(t('gallery.deleteFailed'));
            return;
          }
          invalidatePrivateImages('signout');
          try {
            sessionStorage.setItem('private-image-account-deletion', response.status === 202 ? 'pending' : 'complete');
          } catch {
            if (response.status === 202) alert(t('settings.cleanupPending'));
          }
          // The account has been revoked server-side even if sign-out's browser request fails.
          await signOut({ redirect: false, callbackUrl: '/' }).catch(() => undefined);
          window.location.replace('/');
        } catch {
          alert(t('gallery.deleteFailed'));
        }
      }
    });
  };

  if (status === 'loading' || isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (!session?.user) {
    return null;
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b bg-white/80 backdrop-blur-sm sticky top-0 z-50">
        <div className="container mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => router.back()}
              className="text-muted-foreground hover:text-foreground"
            >
              ← {t('ui.back')}
            </Button>
            <div className="flex items-center space-x-2">
              <SettingsIcon className="h-5 w-5 text-primary" />
              <h1 className="text-xl font-semibold">{t('settings.title')}</h1>
            </div>
          </div>
          <Link
            href="/"
            className="flex items-center space-x-2 font-semibold text-base hover:opacity-80 transition-opacity"
          >
            <Camera className="h-5 w-5 text-primary" aria-hidden="true" />
            <span>SnapThere</span>
          </Link>
        </div>
      </header>

      <div className="container mx-auto px-4 py-8 max-w-4xl">
        <div className="space-y-6">
          {/* 用户信息卡片 */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <User className="h-5 w-5" />
                <span>{t('settings.account')}</span>
              </CardTitle>
              <CardDescription>
                {t('settings.accountDesc')}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center space-x-4">
                <Avatar className="h-16 w-16">
                  <AvatarImage src={session.user.image || ''} alt={session.user.name || ''} />
                  <AvatarFallback className="text-lg">
                    {session.user.name?.charAt(0) || 'U'}
                  </AvatarFallback>
                </Avatar>
                <div className="space-y-1">
                  <h3 className="text-lg font-medium">{session.user.name || t('settings.noName')}</h3>
                  {session.user.email && (
                    <p className="text-muted-foreground">{session.user.email}</p>
                  )}
                  <Badge variant="secondary" className="text-xs">
                    {userProvider === 'twitter' ? t('settings.twitterAccount') : 
                     userProvider === 'google' ? t('settings.googleAccount') : 
                     userProvider === 'email' ? t('settings.emailAccount') : 
                     t('settings.thirdPartyAccount')}
                  </Badge>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* 使用统计卡片 */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <Camera className="h-5 w-5" />
                <span>{t('settings.usageStats')}</span>
              </CardTitle>
              <CardDescription>
                {t('settings.usageStatsDesc')}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="text-center p-4 bg-muted/50 rounded-lg">
                  <div className="text-2xl font-bold text-primary">{userStats.totalImages}</div>
                  <div className="text-sm text-muted-foreground">{t('settings.totalImages')}</div>
                </div>
                <div className="text-center p-4 bg-muted/50 rounded-lg">
                  <div className="text-2xl font-bold text-primary">{userStats.dailyUsage}</div>
                  <div className="text-sm text-muted-foreground">{t('settings.dailyUsed')}</div>
                </div>
                <div className="text-center p-4 bg-muted/50 rounded-lg">
                  <div className="text-2xl font-bold text-muted-foreground">{userStats.dailyLimit}</div>
                  <div className="text-sm text-muted-foreground">{t('settings.dailyLimit')}</div>
                </div>
              </div>
              
              <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span>{t('settings.dailyProgress')}</span>
                  <span>{userStats.dailyUsage}/{userStats.dailyLimit}</span>
                </div>
                <div className="w-full bg-muted rounded-full h-2">
                  <div 
                    className="bg-primary h-2 rounded-full transition-all duration-300"
                    style={{ width: `${Math.min((userStats.dailyUsage / userStats.dailyLimit) * 100, 100)}%` }}
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* 语言设置卡片 */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <Globe className="h-5 w-5" />
                <span>{t('settings.language')}</span>
              </CardTitle>
              <CardDescription>
                {t('settings.languageDesc')}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                <button
                  onClick={() => setLocale('zh')}
                  className={`w-full flex items-center justify-between p-3 border rounded-lg transition-colors ${
                    locale === 'zh' 
                      ? 'bg-primary/5 border-primary' 
                      : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                  }`}
                >
                  <div className="text-left">
                    <div className="font-medium">{t('settings.simplifiedChinese')}</div>
                    <div className="text-sm text-muted-foreground">Simplified Chinese</div>
                  </div>
                  {locale === 'zh' && (
                    <Badge variant="default">{t('settings.current')}</Badge>
                  )}
                </button>
                <button
                  onClick={() => setLocale('en')}
                  className={`w-full flex items-center justify-between p-3 border rounded-lg transition-colors ${
                    locale === 'en' 
                      ? 'bg-primary/5 border-primary' 
                      : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                  }`}
                >
                  <div className="text-left">
                    <div className="font-medium">{t('settings.english')}</div>
                    <div className="text-sm text-muted-foreground">English (US)</div>
                  </div>
                  {locale === 'en' && (
                    <Badge variant="default">{t('settings.current')}</Badge>
                  )}
                </button>
              </div>
            </CardContent>
          </Card>

          {/* 快捷操作卡片 */}
          <Card>
            <CardHeader>
              <CardTitle>{t('settings.quickActions')}</CardTitle>
              <CardDescription>
                {t('settings.quickActionsDesc')}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button
                variant="outline"
                className="w-full justify-start"
                onClick={() => router.push('/gallery')}
              >
                <Download className="h-4 w-4 mr-2" />
                {t('settings.viewGallery')}
              </Button>
              <Button
                variant="outline"
                className="w-full justify-start"
                onClick={() => router.push('/create')}
              >
                <Camera className="h-4 w-4 mr-2" />
                {t('settings.createNew')}
              </Button>
              {canViewAdminStats && (
                <Link
                  href="/settings/admin"
                  prefetch={false}
                  className={buttonVariants({
                    variant: 'outline',
                    className: 'w-full justify-start',
                  })}
                >
                  <BarChart3 className="h-4 w-4 mr-2" aria-hidden="true" />
                  {t('settings.adminStats')}
                </Link>
              )}
            </CardContent>
          </Card>

          <Separator />

          {/* 账户操作卡片 */}
          <Card className="border-destructive/20">
            <CardHeader>
              <CardTitle className="text-destructive">{t('settings.accountActions')}</CardTitle>
              <CardDescription>
                {t('settings.accountActionsDesc')}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button
                variant="outline"
                className="w-full justify-start"
                onClick={handleSignOut}
              >
                <LogOut className="h-4 w-4 mr-2" />
                {t('ui.logout')}
              </Button>
              <Button
                variant="destructive"
                className="w-full justify-start"
                onClick={handleDeleteAccount}
              >
                <Trash2 className="h-4 w-4 mr-2" />
                {t('settings.deleteAccount')}
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* 确认对话框 */}
      <ConfirmDialog />
    </div>
  );
}