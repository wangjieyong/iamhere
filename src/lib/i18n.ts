import { FILE_LIMITS } from '@/lib/constants';

// 类型定义
export type Locale = 'zh' | 'en';

interface Translations {
  [locale: string]: {
    [key: string]: string;
  };
}

const translations: Translations = {
  zh: {
    // 导航
    'nav.home': '首页',
    'nav.create': '开始创作',
    'nav.gallery': '图库',
    
    // 首页
    'home.title': '此刻，身在四方。',
    'home.subtitle': 'AI 带你环游世界，只需一张自拍。',
    'home.description': '你在哪里，世界就在哪里。',
    'home.cta': '立即免费体验',
    'home.whyUnique': '为何独一无二？',
    'home.globalLocations': '全球地点',
    'home.globalLocationsDesc': '覆盖世界各地知名景点',
    'home.fastGeneration': '快速生成',
    'home.fastGenerationDesc': '几秒钟内完成AI创作',
    'home.freeToUse': '免费使用',
    'home.freeToUseDesc': '无需付费，立即体验',
    'home.generateFirst': '生成你的第一张 AI 旅行大片',
    
    // 功能介绍
    'home.features.title': 'AI旅行影像生成',
    'home.features.description': '上传自拍 + 选择地点 = 专属旅行大片',
    
    // 使用步骤
    'home.howItWorks.title': '三步，开启时空漫游',
    'home.howItWorks.step1.title': '📸 拍张照，上传',
    'home.howItWorks.step1.description': '你的瞬间，一秒上传，支持多种图片格式',
    'home.howItWorks.step2.title': '🗺️ 选个地，到达',
    'home.howItWorks.step2.description': '全球景点，你的远方，想去哪就去哪',
    'home.howItWorks.step3.title': '✨ 变大片，创造',
    'home.howItWorks.step3.description': 'AI 魔法，你的故事，瞬间穿越时空',
    
    // 创建页面
    'create.backToHome': '返回首页',
    'create.workshop': 'AI创作工坊',
    'create.title': '创造你的AI旅行体验',
    'create.subtitle': '上传照片，选择地点，AI帮你创作专属旅行大片',
    'create.step1': '上传照片',
    'create.step2': '选择地点',
    'create.startGenerate': '开始生成',
    'create.loading': '正在加载...',
    'create.redirecting': '正在跳转到登录页面...',
    'create.uploadAndSelect': '请上传图片并选择地理位置',
    'create.invalidFormat': '选择的图片格式无效，请重新上传',
    'create.loginRequired': '请先登录后再使用图片生成功能',
    'create.dailyLimitReached': '今日使用次数已达上限，请明天再试',
    'create.startCreating': '开始AI创作',
    'create.generating': '正在生成中...',
    'create.generationComplete': '生成完成！',
    'create.viewInGallery': '查看图库',
    'create.createAnother': '再创作一张',
    'create.resultTitle': '你的AI旅行大片已生成！',
    'create.location': '地点：',
    'create.originalImage': '原始图片',
    'create.generatedImage': 'AI生成图片',
    'create.downloadImage': '下载图片',
    'create.createAgain': '重新创作',
    
    // Gallery page
    'gallery.title': '我的AI旅行图片',
    'gallery.loading': '正在加载...',
    'gallery.redirecting': '正在跳转到登录页面...',
    'gallery.loadingGallery': '正在加载图库...',
    'gallery.backToHome': '返回首页',
    'gallery.myGallery': '我的图库',
    'gallery.newCreation': '新建创作',
    'gallery.noWorks': '还没有创作作品',
    'gallery.startFirstCreation': '开始你的第一次AI旅行创作，生成独特的旅行场景图片',
    'gallery.startCreating': '开始创作',
    'gallery.myAIWorks': '我的AI旅行作品',
    'gallery.totalWorks': '共',
    'gallery.worksUnit': '张作品',
    'gallery.aiGeneratedImage': 'AI生成图片',
    'gallery.download': '下载',
    'gallery.share': '分享',
    'gallery.delete': '删除',
    'gallery.shareTitle': '我的AI旅行图片',
    'gallery.shareText': '在',
    'gallery.linkCopied': '链接已复制到剪贴板',
    'gallery.deleteTitle': '删除图片',
    'gallery.deleteMessage': '确定要删除这张图片吗？此操作无法撤销。',
    'gallery.deleteConfirm': '删除',
    'gallery.deleteCancel': '取消',
    'gallery.deleteFailed': '删除失败，请稍后重试',
    'gallery.deleteLoginRequired': '请先登录后再删除图片',
    'gallery.imageNotFound': '图片不存在或已被删除',
    'gallery.deleteNetworkError': '删除失败，请检查网络连接后重试',
    'gallery.workDetails': '作品详情',
    'gallery.location': '地点',
    'gallery.creationTime': '创作时间',
    'gallery.aiPrompt': 'AI提示词',
    'gallery.aiTravelAt': '在{location}的AI旅行体验',
    'gallery.confirmDelete': '确定要删除这张图片吗？',
    'gallery.deleteSuccess': '图片删除成功',
    'gallery.empty': '还没有创作作品',
    'gallery.emptyDesc': '快去创作你的第一张AI旅行照片吧！',
    'gallery.loadMore': '加载更多',
    'gallery.loadingMore': '正在加载更多...',
    'gallery.loadFailed': '图库加载失败，请重试',
    'gallery.loadMoreFailed': '加载更多图片失败，请重试',
    'gallery.retry': '重试',
    'gallery.copyLinkFailed': '复制链接失败，请手动复制地址',
    'gallery.downloadFailed': '下载图片失败，请稍后重试',
    
    // 登录页面
    'signin.title': '欢迎回来',
    'signin.subtitle': '登录开始你的AI旅行之旅',
    'signin.googleLogin': '使用 Google 登录',
    'signin.twitterLogin': '使用 Twitter 登录',
    'signin.terms': '服务条款',
    'signin.privacy': '隐私政策',
    'signin.agreement': '登录即表示您同意我们的{terms}和{privacy}',
    
    // Settings page
    'settings.title': '账户设置',
    'settings.language': '语言设置',
    'settings.languageDesc': '选择您的首选语言',
    'settings.simplifiedChinese': '简体中文',
    'settings.english': 'English',
    'settings.account': '个人信息',
    'settings.accountDesc': '您的基本账户信息',
    'settings.noName': '未设置姓名',
    'settings.twitterAccount': 'Twitter 账户',
    'settings.googleAccount': 'Google 账户',
    'settings.emailAccount': '邮箱账户',
    'settings.thirdPartyAccount': '第三方账户',
    'settings.usageStats': '使用统计',
    'settings.usageStatsDesc': '您的图片生成使用情况',
    'settings.totalImages': '总生成图片',
    'settings.dailyUsed': '今日已使用',
    'settings.dailyLimit': '每日限额',
    'settings.dailyProgress': '今日使用进度',
    'settings.current': '当前',
    'settings.comingSoon': '即将推出',
    'settings.quickActions': '快捷操作',
    'settings.quickActionsDesc': '常用功能的快速访问',
    'settings.viewGallery': '查看我的图库',
    'settings.createNew': '创建新图片',
    'settings.accountActions': '账户操作',
    'settings.accountActionsDesc': '退出登录或删除账户',
    'settings.deleteAccount': '删除账户',
    'settings.deleteAccountDesc': '永久删除您的账户和所有数据',
    'settings.confirmDelete': '确认删除',
    'settings.deleteWarning': '此操作不可撤销，将永久删除您的账户和所有相关数据。',
    
    // UI components
    'ui.login': '登录',
    'ui.user': '用户',
    'ui.myGallery': '我的图库',
    'ui.accountSettings': '账户设置',
    'ui.logout': '退出登录',
    'ui.confirm': '确认',
    'ui.cancel': '取消',
    'ui.close': '关闭',
    'ui.save': '保存',
    'ui.loading': '加载中...',
    'ui.error': '错误',
    'ui.success': '成功',
    'ui.warning': '警告',
    'ui.info': '信息',
    'ui.back': '返回',
    
    // 地图选择器
    'map.selectLocation': '选择地点',
    'map.search': '搜索',
    'map.searchPlaceholder': '搜索全球城市或地标…',
    'map.noResults': '未找到相关地点',
    'map.noResultsTip': '请尝试其他关键词或检查拼写',
    'map.clearSearch': '清空搜索',
    'map.searching': '正在搜索…',
    'map.searchFailed': '搜索地点失败，请重试',
    'map.retrieveFailed': '获取地点详情失败，请重试',
    'map.retry': '重试',
    'map.locationTypePoi': '地标',
    'map.locationTypeCity': '城市',
    'map.locationTypeRegion': '地区',
    'map.locationTypePopular': '热门',
    'map.popularLocations': '热门地标',
    'map.recentLocations': '最近使用',
    'map.openMapPicker': '在地图上选点',
    'map.adjustOnMap': '在地图上微调',
    'map.changeLocation': '更换地点',
    'map.mapPickerTitle': '在地图上选择地点',
    'map.mapPickerDescription': '点击地图任意位置或拖动标记选择地点，确认后回填到创作页',
    'map.mapPickerHint': '点击地图任意位置，或拖动标记微调位置',
    'map.mapLoadFailed': '地图加载失败，请稍后重试',
    'map.locateOnMap': '定位到当前位置',
    'map.resolvingLocation': '正在解析地点…',
    'map.reverseFailed': '解析地点失败，请重试',
    'map.nearbyLocations': '附近地点',
    'map.confirmSelection': '确认选择',
    'map.cancel': '取消',
    'map.close': '关闭',
    'map.locationSelected': '已选择位置',
    'map.selectLocationDesc': '搜索全球任意城市或地标，或在地图上选点',
    'map.coordinates': '坐标',
    'map.getCurrentLocation': '获取当前位置',
    'map.locating': '定位中…',
    'map.geolocationNotSupported': '您的浏览器不支持地理定位',
    'map.locationPermissionDenied': '定位权限被拒绝，请在浏览器设置中允许定位',
    'map.locationUnavailable': '无法获取当前位置，请稍后重试',
    'map.serviceUnavailable': '地点服务暂不可用',
    'map.serviceUnavailableDesc': '请配置 Mapbox 访问令牌后再选择地点',
    
    // 图片上传
    'upload.title': '上传图片',
    'upload.description': '上传一张图片，AI将基于此图片和地理位置生成新的旅行场景',
    'upload.dragDrop': '点击或拖拽图片到此处',
    'upload.dropToUpload': '释放文件以上传',
    'upload.selectAgain': '重新选择图片',
    'upload.removeImage': '移除图片',
    'upload.supportedFormats': '支持 JPG、PNG、WebP 格式，最大',
    'upload.maxSize': `最大文件大小：${FILE_LIMITS.MAX_IMAGE_SIZE_MB}MB`,
    'upload.fileSizeError': '文件大小不能超过',
    'upload.validationFailed': '文件验证失败',
    'upload.previewImage': '预览图片',
    
    // 确认对话框
    'dialog.confirmAction': '确认操作',
    'dialog.confirm': '确定',
    'dialog.cancel': '取消',
    
    // 错误信息
    'error.loginRequired': '请先登录',
    'error.unauthorized': '没有权限执行此操作',
    'error.dailyLimitReached': '今日生成次数已达上限',
    'error.invalidImage': '无效的图片格式',
    'error.uploadFailed': '图片上传失败',
    'error.networkError': '网络连接错误',
    'error.serverError': '服务器错误',
    'error.unknownError': '未知错误',

    // AI 服务失败（按后端原因码区分，便于用户判断该做什么）
    'error.aiQuotaExceeded': 'AI 服务配额已用尽，请稍后重试或明天再试',
    'error.aiTimeout': 'AI 服务处理超时，请稍后重试',
    'error.aiNetworkError': '暂时无法连接 AI 服务，请稍后重试',
    'error.aiConfigError': 'AI 服务配置异常，请联系管理员',
    'error.aiSafetyBlocked': '该图片无法生成结果，请更换照片后重试',
    'error.aiRetryWithNewPhoto': '本次未能生成图片，请调整照片或稍后重试',
    
    // Authentication
    'auth.welcomeBack': '欢迎回来',
    'auth.signInDescription': '登录开始你的AI旅行之旅',
    'auth.signingIn': '登录中...',
    'auth.signInWithGoogle': '使用 Google 登录',
    'auth.signInWithTwitter': '使用 Twitter 登录',
    'auth.signInWithEmail': '使用邮箱登录',
    'auth.emailPlaceholder': '请输入您的邮箱地址',
    'auth.sendMagicLink': '使用邮箱登录',
    'auth.sendingMagicLink': '发送中...',
    'auth.magicLinkSent': '邮件已发送',
    'auth.magicLinkSentDesc': '请检查您的邮箱，点击链接完成登录',
    'auth.checkEmail': '检查邮箱',
    'auth.resendLink': '重新发送',
    'auth.orContinueWith': '或继续使用',
    'auth.agreementText': '登录即表示您同意我们的',
    'auth.termsOfService': '服务条款',
    'auth.and': '和',
    'auth.privacyPolicy': '隐私政策',
    'auth.backToHome': '返回首页',
    'auth.error.oauthSignin': '启动第三方登录失败，请稍后重试。',
    'auth.error.oauthCallback': '第三方登录回调失败，请重试或改用其他登录方式。',
    'auth.error.oauthCreateAccount': '无法创建第三方登录账户，请重试或改用邮箱登录。',
    'auth.error.emailCreateAccount': '无法创建邮箱账户，请稍后重试。',
    'auth.error.callback': '登录回调处理失败，请重试。',
    'auth.error.oauthAccountNotLinked': '该邮箱已关联其他登录方式，请使用原登录方式登录。',
    'auth.error.emailSignin': '登录邮件发送失败，请检查邮箱地址或稍后重试。',
    'auth.error.credentialsSignin': '登录验证失败，请重试。',
    'auth.error.sessionRequired': '请先登录后再访问该页面。',
    'auth.error.accessDenied': '访问被拒绝，您没有权限完成此登录。',
    'auth.error.verification': '验证链接已失效或已被使用，请重新发送。',
    'auth.error.configuration': '服务器认证配置异常，请联系管理员。',
    'auth.error.default': '登录失败，请稍后重试。',

    // 登录错误页
    'auth.error.title': '登录失败',
    'auth.error.codeLabel': '错误代码',
    'auth.error.retry': '重新登录',
    'auth.error.backHome': '返回首页',
    'auth.error.helpPrefix': '如果问题持续存在，请',
    'auth.error.contact': '联系我们',
    'auth.error.signin': '登录失败，请重试',
    'auth.error.unknown': '登录过程中发生未知错误，请重试',
    
    // 语言
    'language.chinese': '中文',
    'language.english': 'English',
    
    // 通用按钮
    'common.generate': '生成',
    'common.download': '下载',
    'common.share': '分享',
    
    // 元数据
    'meta.title': 'SnapHere - AI Travel Shot',
    'meta.description': '上传自拍，选择地点，AI瞬间生成专属旅行大片。免费体验AI带你环游世界的魅力。',
    'meta.keywords': 'AI旅行,照片生成,人工智能,旅行摄影,自拍,地点,免费',
    'meta.author': 'SnapHere',
    'meta.siteName': '此刻，身在四方'
  },
  en: {
    // 导航
    'nav.home': 'Home',
    'nav.create': 'Create',
    'nav.gallery': 'Gallery',
    
    // 首页
    'home.title': 'Anywhere, Everywhere.',
    'home.subtitle': 'One snap. AI does the rest.',
    'home.description': 'Wherever you are, the world awaits.',
    'home.cta': 'Try Free Now',
    'home.whyUnique': 'Why Unique?',
    'home.globalLocations': 'Global Destinations',
    'home.globalLocationsDesc': 'Covering famous landmarks worldwide',
    'home.fastGeneration': 'Fast Generation',
    'home.fastGenerationDesc': 'Complete AI creation in seconds',
    'home.freeToUse': 'Free to Use',
    'home.freeToUseDesc': 'No payment required, try instantly',
    'home.generateFirst': 'Generate Your First AI Travel Photo',
    
    // Features
    'home.features.title': 'AI Travel Image Generation',
    'home.features.description': 'Upload selfie + Choose destination = Instant travel magic',
    
    // How it works
    'home.howItWorks.title': 'Three Steps to Time Travel',
    'home.howItWorks.step1.title': '📸 Upload',
    'home.howItWorks.step1.description': 'Your moment, instant upload, supports multiple image formats',
    'home.howItWorks.step2.title': '🗺️ Choose',
    'home.howItWorks.step2.description': 'Global destinations, your journey, go wherever you want',
    'home.howItWorks.step3.title': '✨ Create',
    'home.howItWorks.step3.description': 'AI magic, your story, instantly travel through time and space',
    
    // Create page
    'create.backToHome': 'Back to Home',
    'create.workshop': 'AI Creation Workshop',
    'create.title': 'Create Your AI Travel Experience',
    'create.subtitle': 'Upload. Select. Create. AI crafts your travel masterpiece.',
    'create.step1': 'Upload Photo',
    'create.step2': 'Select Location',
    'create.startGenerate': 'Start Generation',
    'create.loading': 'Loading...',
    'create.redirecting': 'Redirecting to login page...',
    'create.uploadAndSelect': 'Please upload an image and select a location',
    'create.invalidFormat': 'Invalid image format selected, please upload again',
    'create.loginRequired': 'Please login first to use the image generation feature',
    'create.dailyLimitReached': 'Daily usage limit reached, please try again tomorrow',
    'create.startCreating': 'Start AI Creation',
    'create.generating': 'Generating...',
    'create.generationComplete': 'Generation Complete!',
    'create.viewInGallery': 'View Gallery',
    'create.createAnother': 'Create Another',
    'create.resultTitle': 'Your AI Travel Masterpiece is Ready!',
    'create.location': 'Location: ',
    'create.originalImage': 'Original Image',
    'create.generatedImage': 'AI Generated Image',
    'create.downloadImage': 'Download Image',
    'create.createAgain': 'Create Again',
    
    // Gallery page
    'gallery.title': 'My AI Travel Photos',
    'gallery.loading': 'Loading...',
    'gallery.redirecting': 'Redirecting to login page...',
    'gallery.loadingGallery': 'Loading gallery...',
    'gallery.backToHome': 'Back to Home',
    'gallery.myGallery': 'My Gallery',
    'gallery.newCreation': 'New Creation',
    'gallery.noWorks': 'No creations yet',
    'gallery.startFirstCreation': 'Start your first AI travel creation and generate unique travel scene images',
    'gallery.startCreating': 'Start Creating',
    'gallery.myAIWorks': 'My AI Travel Works',
    'gallery.totalWorks': 'Total',
    'gallery.worksUnit': 'works',
    'gallery.aiGeneratedImage': 'AI Generated Image',
    'gallery.download': 'Download',
    'gallery.share': 'Share',
    'gallery.delete': 'Delete',
    'gallery.shareTitle': 'My AI Travel Photos',
    'gallery.shareText': 'AI travel experience at',
    'gallery.linkCopied': 'Link copied to clipboard',
    'gallery.deleteTitle': 'Delete Photo',
    'gallery.deleteMessage': 'Are you sure you want to delete this photo? This action cannot be undone.',
    'gallery.deleteConfirm': 'Delete',
    'gallery.deleteCancel': 'Cancel',
    'gallery.deleteFailed': 'Delete failed, please try again later',
    'gallery.deleteLoginRequired': 'Please login first to delete photos',
    'gallery.imageNotFound': 'Image not found or has been deleted',
    'gallery.deleteNetworkError': 'Delete failed, please check your network connection and try again',
    'gallery.workDetails': 'Work Details',
    'gallery.location': 'Location',
    'gallery.creationTime': 'Creation Time',
    'gallery.aiPrompt': 'AI Prompt',
    'gallery.aiTravelAt': 'AI Travel Experience at {location}',
    'gallery.confirmDelete': 'Are you sure you want to delete this photo?',
    'gallery.deleteSuccess': 'Photo deleted successfully',
    'gallery.empty': 'No creations yet',
    'gallery.emptyDesc': 'Go create your first AI travel photo!',
    'gallery.loadMore': 'Load More',
    'gallery.loadingMore': 'Loading more...',
    'gallery.loadFailed': 'Failed to load gallery. Please try again.',
    'gallery.loadMoreFailed': 'Failed to load more photos. Please try again.',
    'gallery.retry': 'Retry',
    'gallery.copyLinkFailed': 'Failed to copy link. Please copy it manually.',
    'gallery.downloadFailed': 'Failed to download image. Please try again.',
    
    // Sign in page
    'signin.title': 'Welcome Back',
    'signin.subtitle': 'Sign in to start your AI travel journey',
    'signin.googleLogin': 'Sign in with Google',
    'signin.twitterLogin': 'Sign in with Twitter',
    'signin.terms': 'Terms of Service',
    'signin.privacy': 'Privacy Policy',
    'signin.agreement': 'By signing in, you agree to our {terms} and {privacy}',
    
    // Settings page
    'settings.title': 'Account Settings',
    'settings.language': 'Language Settings',
    'settings.languageDesc': 'Choose your preferred language',
    'settings.simplifiedChinese': '简体中文',
    'settings.english': 'English',
    'settings.account': 'Personal Information',
    'settings.accountDesc': 'Your basic account information',
    'settings.noName': 'Name not set',
    'settings.twitterAccount': 'Twitter Account',
    'settings.googleAccount': 'Google Account',
    'settings.emailAccount': 'Email Account',
    'settings.thirdPartyAccount': 'Third-party Account',
    'settings.usageStats': 'Usage Statistics',
    'settings.usageStatsDesc': 'Your image generation usage',
    'settings.totalImages': 'Total Generated',
    'settings.dailyUsed': 'Used Today',
    'settings.dailyLimit': 'Daily Limit',
    'settings.dailyProgress': 'Daily Progress',
    'settings.current': 'Current',
    'settings.comingSoon': 'Coming Soon',
    'settings.quickActions': 'Quick Actions',
    'settings.quickActionsDesc': 'Quick access to common features',
    'settings.viewGallery': 'View My Gallery',
    'settings.createNew': 'Create New Image',
    'settings.accountActions': 'Account Actions',
    'settings.accountActionsDesc': 'Sign out or delete account',
    'settings.deleteAccount': 'Delete Account',
    'settings.deleteAccountDesc': 'Permanently delete your account and all data',
    'settings.confirmDelete': 'Confirm Delete',
    'settings.deleteWarning': 'This action cannot be undone. It will permanently delete your account and all related data.',
    
    // UI components
    'ui.login': 'Login',
    'ui.user': 'User',
    'ui.myGallery': 'My Gallery',
    'ui.accountSettings': 'Account Settings',
    'ui.logout': 'Logout',
    'ui.confirm': 'Confirm',
    'ui.cancel': 'Cancel',
    'ui.close': 'Close',
    'ui.save': 'Save',
    'ui.loading': 'Loading...',
    'ui.error': 'Error',
    'ui.success': 'Success',
    'ui.warning': 'Warning',
    'ui.info': 'Info',
    'ui.back': 'Back',
    
    // Map selector
    'map.selectLocation': 'Select Location',
    'map.search': 'Search',
    'map.searchPlaceholder': 'Search cities or landmarks worldwide…',
    'map.noResults': 'No places found',
    'map.noResultsTip': 'Please try other keywords or check spelling',
    'map.clearSearch': 'Clear search',
    'map.searching': 'Searching…',
    'map.searchFailed': 'Failed to search places, please retry',
    'map.retrieveFailed': 'Failed to load place details, please retry',
    'map.retry': 'Retry',
    'map.locationTypePoi': 'Landmark',
    'map.locationTypeCity': 'City',
    'map.locationTypeRegion': 'Region',
    'map.locationTypePopular': 'Popular',
    'map.popularLocations': 'Popular Landmarks',
    'map.recentLocations': 'Recently Used',
    'map.openMapPicker': 'Pick on Map',
    'map.adjustOnMap': 'Adjust on Map',
    'map.changeLocation': 'Change Location',
    'map.mapPickerTitle': 'Choose a Location on the Map',
    'map.mapPickerDescription': 'Click anywhere on the map or drag the marker to pick a location, then confirm to apply it',
    'map.mapPickerHint': 'Click anywhere on the map, or drag the marker to fine-tune',
    'map.mapLoadFailed': 'Failed to load the map, please try again later',
    'map.locateOnMap': 'Go to My Location',
    'map.resolvingLocation': 'Resolving location…',
    'map.reverseFailed': 'Failed to resolve location, please retry',
    'map.nearbyLocations': 'Nearby',
    'map.confirmSelection': 'Confirm Selection',
    'map.cancel': 'Cancel',
    'map.close': 'Close',
    'map.locationSelected': 'Location Selected',
    'map.selectLocationDesc': 'Search any city or landmark worldwide, or pick a point on the map',
    'map.coordinates': 'Coordinates',
    'map.getCurrentLocation': 'Get Current Location',
    'map.locating': 'Locating…',
    'map.geolocationNotSupported': 'Your browser does not support geolocation',
    'map.locationPermissionDenied': 'Location permission denied, please allow location access in browser settings',
    'map.locationUnavailable': 'Unable to get your current location, please try again later',
    'map.serviceUnavailable': 'Location service is currently unavailable',
    'map.serviceUnavailableDesc': 'Please configure a Mapbox access token to select a location',
    
    // Image upload
    'upload.title': 'Upload Image',
    'upload.description': 'Upload image, AI creates location-based travel scenes',
    'upload.dragDrop': 'Click or drag image here',
    'upload.dropToUpload': 'Drop files to upload',
    'upload.selectAgain': 'Select Another Image',
    'upload.removeImage': 'Remove image',
    'upload.supportedFormats': 'Supports JPG, PNG, WebP formats, max',
    'upload.maxSize': `Maximum file size: ${FILE_LIMITS.MAX_IMAGE_SIZE_MB}MB`,
    'upload.fileSizeError': 'File size cannot exceed',
    'upload.validationFailed': 'File validation failed',
    'upload.previewImage': 'Preview Image',
    
    // Confirm dialog
    'dialog.confirmAction': 'Confirm Action',
    'dialog.confirm': 'Confirm',
    'dialog.cancel': 'Cancel',
    
    // Error messages
    'error.loginRequired': 'Please login first',
    'error.unauthorized': 'No permission to perform this action',
    'error.dailyLimitReached': 'Daily generation limit reached',
    'error.invalidImage': 'Invalid image format',
    'error.uploadFailed': 'Image upload failed',
    'error.networkError': 'Network connection error',
    'error.serverError': 'Server error',
    'error.unknownError': 'Unknown error',

    // AI service failures (matched to backend reason codes)
    'error.aiQuotaExceeded': 'AI service quota exhausted, please try again later or tomorrow',
    'error.aiTimeout': 'The AI service timed out, please try again later',
    'error.aiNetworkError': 'Cannot reach the AI service right now, please try again later',
    'error.aiConfigError': 'AI service is misconfigured, please contact the administrator',
    'error.aiSafetyBlocked': 'This photo cannot be processed, please try a different one',
    'error.aiRetryWithNewPhoto': 'Could not generate an image this time, please adjust the photo or try again later',
    
    // Authentication
    'auth.welcomeBack': 'Welcome Back',
    'auth.signInDescription': 'Sign in to start your AI travel journey',
    'auth.signingIn': 'Signing in...',
    'auth.signInWithGoogle': 'Sign in with Google',
    'auth.signInWithTwitter': 'Sign in with Twitter',
    'auth.signInWithEmail': 'Sign in with Email',
    'auth.emailPlaceholder': 'Enter your email address',
    'auth.sendMagicLink': 'Sign in with Email',
    'auth.sendingMagicLink': 'Sending...',
    'auth.magicLinkSent': 'Email Sent',
    'auth.magicLinkSentDesc': 'Please check your email and click the link to complete sign in',
    'auth.checkEmail': 'Check Your Email',
    'auth.resendLink': 'Resend Link',
    'auth.orContinueWith': 'Or continue with',
    'auth.agreementText': 'By signing in, you agree to our',
    'auth.termsOfService': 'Terms of Service',
    'auth.and': 'and',
    'auth.privacyPolicy': 'Privacy Policy',
    'auth.backToHome': 'Back to Home',
    'auth.error.oauthSignin': 'Unable to start sign-in with the third-party provider. Please try again.',
    'auth.error.oauthCallback': 'Sign-in callback failed. Please try again or use another sign-in method.',
    'auth.error.oauthCreateAccount': 'Could not create an account with this provider. Please try again or sign in with email.',
    'auth.error.emailCreateAccount': 'Could not create an email account. Please try again later.',
    'auth.error.callback': 'Sign-in callback error. Please try again.',
    'auth.error.oauthAccountNotLinked': 'This email is already linked to another sign-in method. Please sign in with your original provider.',
    'auth.error.emailSignin': 'Failed to send the sign-in email. Please check your email address or try again later.',
    'auth.error.credentialsSignin': 'Sign-in verification failed. Please try again.',
    'auth.error.sessionRequired': 'Please sign in to access this page.',
    'auth.error.accessDenied': 'Access denied. You do not have permission to sign in.',
    'auth.error.verification': 'The sign-in link has expired or has already been used. Please request a new one.',
    'auth.error.configuration': 'Server authentication configuration error. Please contact support.',
    'auth.error.default': 'Sign-in failed. Please try again.',

    // Auth error page
    'auth.error.title': 'Sign-in failed',
    'auth.error.codeLabel': 'Error code',
    'auth.error.retry': 'Try again',
    'auth.error.backHome': 'Back to Home',
    'auth.error.helpPrefix': 'If the problem persists, please',
    'auth.error.contact': 'contact us',
    'auth.error.signin': 'Sign-in failed. Please try again.',
    'auth.error.unknown': 'An unknown error occurred during sign-in. Please try again.',
    
    // Common actions
    'common.generate': 'Generate',
    'common.download': 'Download',
    'common.share': 'Share',
    
    // Language switcher
    'language.chinese': '中文',
    'language.english': 'English',
    
    // Metadata
    'meta.title': 'SnapHere - AI Travel Shot',
    'meta.description': 'One snap. AI does the rest. Choose a location, and AI instantly generates your exclusive travel photos. Experience the magic of AI taking you around the world for free.',
    'meta.keywords': 'AI travel,photo generation,artificial intelligence,travel photography,selfie,location,free',
    'meta.author': 'SnapHere',
    'meta.siteName': 'Anywhere, Everywhere'
  }
};

// Cookie 工具函数
function getCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const value = `; ${document.cookie}`;
  const parts = value.split(`; ${name}=`);
  if (parts.length === 2) return parts.pop()?.split(';').shift() || null;
  return null;
}

export function setCookie(name: string, value: string, days: number = 365) {
  if (typeof document === 'undefined') return;
  const expires = new Date();
  expires.setTime(expires.getTime() + days * 24 * 60 * 60 * 1000);
  document.cookie = `${name}=${value};expires=${expires.toUTCString()};path=/`;
}

// 获取当前语言 - 修复SSR水合错误
export function getLocale(): Locale {
  if (typeof window !== 'undefined') {
    // 客户端：从 cookie 读取，如果没有则默认英文
    const cookieLocale = getCookie('locale') as Locale;
    if (cookieLocale && (cookieLocale === 'zh' || cookieLocale === 'en')) {
      return cookieLocale;
    }
    return 'en'; // 默认英文
  }
  
  // 服务端：默认英文
  return 'en';
}

// 设置语言 - 使用cookie而不是localStorage
export function setLocale(locale: Locale) {
  setCookie('locale', locale);
}

// 翻译函数
export function t(key: string, locale?: Locale): string {
  const currentLocale = locale || getLocale();
  
  // 直接使用完整的键来查找翻译
  const translation = translations[currentLocale]?.[key];
  
  return translation || key; // 如果找不到翻译，返回原始 key
}
