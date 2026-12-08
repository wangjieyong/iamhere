import type { Locale } from './i18n';

export type LegalSection = {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
};

export type LegalDoc = {
  title: string;
  effectiveDate: string;
  intro: string[];
  sections: LegalSection[];
};

export type ContactDoc = LegalDoc & {
  supportEmail: string;
  privacyEmail: string;
  supportLabel: string;
  privacyLabel: string;
  responseNote: string;
};

export type LegalUi = {
  backHome: string;
  footerTerms: string;
  footerPrivacy: string;
  footerContact: string;
  footerNavLabel: string;
  relatedLinksLabel: string;
  signIn: string;
  copyright: string;
};

export const LEGAL_EFFECTIVE_DATE = '2026-12-01';

const EN_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function formatEffectiveDate(locale: Locale): string {
  const [year, month, day] = LEGAL_EFFECTIVE_DATE.split('-').map(Number);
  if (locale === 'zh') {
    return `生效日期：${year} 年 ${month} 月 ${day} 日`;
  }
  return `Effective date: ${EN_MONTHS[month - 1]} ${day}, ${year}`;
}

const SUPPORT_EMAIL = 'support@snapthere.app';
const PRIVACY_EMAIL = 'privacy@snapthere.app';

const enTerms: LegalDoc = {
  title: 'Terms of Service',
  effectiveDate: formatEffectiveDate('en'),
  intro: [
    'Welcome to SnapThere. These Terms of Service ("Terms") govern your access to and use of the SnapThere website at https://snapthere.app, including the AI travel photo generation service, account features, and public gallery pages (together, the "Service").',
    'By creating an account, signing in, or otherwise using the Service, you agree to these Terms. If you do not agree, please do not use the Service.',
  ],
  sections: [
    {
      heading: '1. Acceptance and Eligibility',
      paragraphs: [
        'You must be at least 13 years old to use the Service. If you are below the age of digital consent in your jurisdiction, you may only use the Service with the involvement and consent of a parent or legal guardian.',
        'By using the Service, you represent that you have the legal capacity to enter into these Terms and that you will comply with all applicable laws.',
      ],
    },
    {
      heading: '2. The Service',
      paragraphs: [
        'SnapThere uses artificial intelligence to generate travel-style images from a photo you upload and a location you select. The Service also lets you create an account, save generated images to your gallery, and share individual images through public links.',
        'The Service depends on third-party providers, including OAuth identity providers, mapping and geocoding services, AI image generation services, and hosting infrastructure. Availability, features, and daily usage limits may change, and the Service may be interrupted or discontinued.',
        'The Service is currently offered free of charge. We may introduce or change usage limits, features, or fees in the future, and will provide notice where required by law.',
      ],
    },
    {
      heading: '3. Accounts and OAuth Sign-In',
      paragraphs: [
        'You can sign in using a supported third-party identity provider, such as Google or Twitter/X, or another method we make available. Your use of those providers is also governed by their own terms and privacy policies.',
        'You are responsible for maintaining the security of your account and for all activity that occurs under it. Do not share your account or credentials. Notify us promptly if you believe your account has been compromised.',
      ],
    },
    {
      heading: '4. Your Content and Permission to Process It',
      paragraphs: [
        'You retain ownership of the photos, prompts, and other content you submit to the Service ("Your Content").',
        'You grant SnapThere a limited, worldwide, non-exclusive, royalty-free license to host, process, transmit, and display Your Content solely as needed to operate and provide the Service. This includes sending an uploaded photo to our AI provider to generate an image, storing generated images in your gallery, and rendering a public page when you choose to share an image.',
        'You represent and warrant that you own or have all necessary rights and permissions to submit Your Content, including the consent of any identifiable person depicted in a photo. Do not upload images of minors or of other people without the appropriate consent, and do not upload third-party copyrighted material unless you have the right to do so.',
      ],
    },
    {
      heading: '5. AI-Generated Content',
      paragraphs: [
        'AI-generated output may be inaccurate, unexpected, or non-unique, and may resemble content generated for other users. Generated images are not professional advice and should not be relied on for factual, legal, safety, medical, or financial decisions.',
        'You are responsible for how you use generated content, including whether you have the rights needed to publish or share it. Depending on your jurisdiction, AI-generated output may not be protected by copyright.',
      ],
    },
    {
      heading: '6. Acceptable Use',
      paragraphs: ['You agree not to use the Service to:'],
      bullets: [
        'violate any law, regulation, or third-party right;',
        'infringe intellectual property, privacy, or publicity rights;',
        'impersonate another person or misrepresent your affiliation;',
        'generate or share images of another person without their consent, or any sexualized, exploitative, or harmful depiction of a minor;',
        'create or distribute hateful, harassing, violent, or otherwise objectionable content;',
        'bypass usage limits, quotas, authentication, or security controls;',
        'reverse engineer, scrape, overload, or otherwise interfere with the Service;',
        'upload malware or attempt to gain unauthorized access to systems or data;',
        'violate the terms of any third-party service used with the Service.',
      ],
    },
    {
      heading: '7. Intellectual Property',
      paragraphs: [
        'The Service, including the SnapThere name, brand, interface, design, and code, is owned by SnapThere or its licensors and is protected by intellectual property laws. These Terms grant you a limited, revocable, non-transferable right to use the Service, and no other rights are granted.',
        'If you send us feedback or suggestions, you grant us a non-exclusive, perpetual, royalty-free license to use them to improve the Service, without obligation to compensate you.',
      ],
    },
    {
      heading: '8. Third-Party Services',
      paragraphs: [
        'The Service integrates with third parties such as Google (OAuth and AI image generation), Twitter/X (OAuth), Mapbox (maps and geocoding), Vercel (hosting and analytics), and optional email or image-storage providers. Your use of those services may be subject to their own terms and privacy policies.',
        'We are not responsible for the availability, content, or practices of third-party services, and you should review their terms before using them.',
      ],
    },
    {
      heading: '9. Availability, Changes, and Termination',
      paragraphs: [
        'We may modify, suspend, or discontinue all or part of the Service at any time. We do not guarantee that the Service will be uninterrupted, timely, secure, or error-free.',
        'We may suspend or terminate your access if you violate these Terms, create risk for other users, or as required by law. You may stop using the Service at any time and may delete your account from the settings page.',
      ],
    },
    {
      heading: '10. Disclaimers',
      paragraphs: [
        'To the maximum extent permitted by applicable law, the Service is provided "as is" and "as available", without warranties of any kind, whether express, implied, or statutory, including warranties of merchantability, fitness for a particular purpose, accuracy, and non-infringement.',
        'Some jurisdictions do not allow the exclusion of certain warranties, so some of the above may not apply to you.',
      ],
    },
    {
      heading: '11. Limitation of Liability',
      paragraphs: [
        'To the maximum extent permitted by applicable law, SnapThere and its operators will not be liable for any indirect, incidental, special, consequential, or punitive damages, or for loss of data, profits, goodwill, or business opportunities, arising out of or related to your use of the Service.',
        'Our aggregate liability for all claims relating to the Service will not exceed the amount you paid us for the Service during the twelve months before the event giving rise to the claim, or, if you have not paid anything, the minimum amount required by applicable law.',
        'Nothing in these Terms limits liability that cannot be limited under applicable law, including mandatory consumer rights.',
      ],
    },
    {
      heading: '12. Indemnification',
      paragraphs: [
        'To the extent permitted by law, you agree to indemnify and hold harmless SnapThere and its operators from claims, damages, losses, and expenses arising from Your Content, your use of the Service, or your violation of these Terms or any third-party right.',
      ],
    },
    {
      heading: '13. Governing Law and Disputes',
      paragraphs: [
        'These Terms are governed by the laws applicable at the place where the operator of SnapThere is established, without regard to conflict-of-law rules. Nothing in these Terms excludes mandatory consumer protection rights available in your country of residence.',
        'Before starting formal proceedings, please contact us at /contact or support@snapthere.app so we can try to resolve the issue informally.',
      ],
    },
    {
      heading: '14. Changes to These Terms',
      paragraphs: [
        'We may update these Terms from time to time. When we do, we will post the updated Terms on this page with a new effective date and, where appropriate, provide additional notice through the Service. Your continued use of the Service after the effective date means you accept the updated Terms.',
      ],
    },
    {
      heading: '15. Contact',
      paragraphs: [
        'Questions about these Terms can be sent to support@snapthere.app or through the contact page at https://snapthere.app/contact.',
      ],
    },
  ],
};

const zhTerms: LegalDoc = {
  title: '服务条款',
  effectiveDate: formatEffectiveDate('zh'),
  intro: [
    '欢迎使用 SnapThere。本服务条款（以下简称“本条款”）适用于您访问和使用 https://snapthere.app 上的 SnapThere 网站，包括 AI 旅行图片生成服务、账号功能以及公开分享页面（以下统称“本服务”）。',
    '创建账号、登录或以其他方式使用本服务，即表示您同意本条款。如果您不同意，请不要使用本服务。',
  ],
  sections: [
    {
      heading: '1. 接受条款与使用资格',
      paragraphs: [
        '您必须年满 13 周岁才能使用本服务。如果您所在司法辖区的数字同意年龄高于 13 周岁，您只能在父母或法定监护人知情并同意的情况下使用本服务。',
        '使用本服务即表示您具备订立本条款的法律行为能力，并承诺遵守所有适用法律。',
      ],
    },
    {
      heading: '2. 服务说明',
      paragraphs: [
        'SnapThere 使用人工智能，根据您上传的照片和选择的地点生成旅行风格图片。本服务还允许您创建账号、将生成的图片保存到图库，并通过公开链接分享单张图片。',
        '本服务依赖第三方提供商，包括 OAuth 身份提供商、地图与地理编码服务、AI 图片生成服务以及托管基础设施。服务可用性、功能及每日使用额度可能发生变化，服务也可能中断或停止。',
        '本服务目前免费提供。我们未来可能新增或调整使用额度、功能或费用，并在法律要求时提供通知。',
      ],
    },
    {
      heading: '3. 账号与 OAuth 登录',
      paragraphs: [
        '您可以使用受支持的第三方身份提供商（例如 Google 或 Twitter/X）或我们提供的其他方式登录。您对这些提供商的使用还受其各自条款和隐私政策约束。',
        '您有责任维护账号安全，并对账号下发生的所有活动负责。请勿共享账号或凭证。如果您认为账号已被盗用，请及时通知我们。',
      ],
    },
    {
      heading: '4. 您的内容与处理许可',
      paragraphs: [
        '您保留对提交至本服务的照片、提示词及其他内容（“您的内容”）的所有权。',
        '您授予 SnapThere 一项有限的、全球范围的、非独占的、免许可费的许可，仅为运营和提供本服务之目的托管、处理、传输和展示您的内容。这包括将上传的照片发送给我们的 AI 提供商以生成图片、将生成图片保存到您的图库，以及在您选择分享时渲染公开页面。',
        '您声明并保证，您拥有或已取得提交您的内容所需的一切权利和许可，包括照片中任何可识别个人的同意。请勿在未取得适当同意的情况下上传未成年人或他人的照片，也请勿上传您无权使用的第三方受版权保护素材。',
      ],
    },
    {
      heading: '5. AI 生成内容',
      paragraphs: [
        'AI 生成结果可能不准确、不符合预期或不具有唯一性，并可能与其他用户生成的内容相似。生成图片不构成专业建议，不应作为事实、法律、安全、医疗或财务决策的依据。',
        '您对生成内容的使用方式负责，包括您是否拥有发布或分享所需的权利。根据您所在司法辖区的规定，AI 生成内容可能不受著作权保护。',
      ],
    },
    {
      heading: '6. 可接受使用',
      paragraphs: ['您同意不会使用本服务从事以下行为：'],
      bullets: [
        '违反任何法律、法规或第三方权利；',
        '侵犯知识产权、隐私权或肖像权；',
        '冒充他人或虚假陈述您的隶属关系；',
        '未经同意生成或分享他人图像，或生成任何涉及未成年人的色情、剥削或有害内容；',
        '制作或传播仇恨、骚扰、暴力或其他令人反感的内容；',
        '绕过使用额度、配额、身份验证或安全控制；',
        '逆向工程、抓取、过载或以其他方式干扰本服务；',
        '上传恶意软件，或试图未经授权访问系统或数据；',
        '违反与本服务配合使用的任何第三方服务的条款。',
      ],
    },
    {
      heading: '7. 知识产权',
      paragraphs: [
        '本服务，包括 SnapThere 名称、品牌、界面、设计和代码，归 SnapThere 或其许可方所有，并受知识产权法律保护。本条款仅授予您有限的、可撤销的、不可转让的使用本服务的权利，不授予任何其他权利。',
        '如果您向我们发送反馈或建议，您授予我们一项非独占的、永久的、免许可费的许可，用于改进本服务，且无需向您支付报酬。',
      ],
    },
    {
      heading: '8. 第三方服务',
      paragraphs: [
        '本服务集成第三方服务，例如 Google（OAuth 与 AI 图片生成）、Twitter/X（OAuth）、Mapbox（地图与地理编码）、Vercel（托管与分析），以及可选的邮件或图片存储提供商。您对这些服务的使用可能受其各自条款和隐私政策约束。',
        '我们不对第三方服务的可用性、内容或做法负责，建议您在使用前查阅其条款。',
      ],
    },
    {
      heading: '9. 服务可用性、变更与终止',
      paragraphs: [
        '我们可能随时修改、暂停或停止本服务的全部或部分内容。我们不保证本服务不间断、及时、安全或无错误。',
        '如果您违反本条款、对其他用户造成风险，或法律要求，我们可能暂停或终止您的访问权限。您可以随时停止使用本服务，并可在设置页面删除账号。',
      ],
    },
    {
      heading: '10. 免责声明',
      paragraphs: [
        '在适用法律允许的最大范围内，本服务按“现状”和“现有”提供，不附带任何明示、默示或法定的保证，包括对适销性、特定用途适用性、准确性及不侵权的保证。',
        '部分司法辖区不允许排除特定保证，因此上述部分内容可能不适用于您。',
      ],
    },
    {
      heading: '11. 责任限制',
      paragraphs: [
        '在适用法律允许的最大范围内，SnapThere 及其运营方不对因您使用本服务而产生的任何间接、附带、特殊、后果性或惩罚性损害，或数据、利润、商誉或商业机会损失承担责任。',
        '我们对与本服务相关的全部索赔的累计责任，不超过您在索赔事件发生前十二个月内为本服务向我们支付的金额；如果您未支付任何费用，则以适用法律要求的最低金额为限。',
        '本条款不限制依法不可限制的责任，包括强制性的消费者权利。',
      ],
    },
    {
      heading: '12. 赔偿',
      paragraphs: [
        '在法律允许的范围内，您同意就因您的内容、您对本服务的使用，或您违反本条款或任何第三方权利而产生的索赔、损害、损失和费用，对 SnapThere 及其运营方进行赔偿并使其免受损害。',
      ],
    },
    {
      heading: '13. 适用法律与争议',
      paragraphs: [
        '本条款适用 SnapThere 运营方设立地所适用的法律，不考虑法律冲突规则。本条款不排除您居住国可享有的强制性消费者保护权利。',
        '在启动正式程序之前，请通过 /contact 或 support@snapthere.app 与我们联系，以便我们尝试非正式解决争议。',
      ],
    },
    {
      heading: '14. 条款变更',
      paragraphs: [
        '我们可能不时更新本条款。更新后，我们会在本页面发布新版本并标注新的生效日期，并在适当情况下通过本服务提供额外通知。生效日期后您继续使用本服务，即表示您接受更新后的条款。',
      ],
    },
    {
      heading: '15. 联系方式',
      paragraphs: [
        '如对本条款有疑问，请发送邮件至 support@snapthere.app，或通过 https://snapthere.app/contact 联系我们。',
      ],
    },
  ],
};

const enPrivacy: LegalDoc = {
  title: 'Privacy Policy',
  effectiveDate: formatEffectiveDate('en'),
  intro: [
    'This Privacy Policy explains how SnapThere ("we", "us", or "our") collects, uses, and shares personal data when you use https://snapthere.app and the related services (the "Service").',
    'We are the controller of the personal data described in this policy. If you have questions or want to exercise your rights, contact us at privacy@snapthere.app.',
  ],
  sections: [
    {
      heading: '1. Who We Are and How to Contact Us',
      paragraphs: [
        'SnapThere operates the AI travel photo generation service available at https://snapthere.app. For privacy questions, data requests, or complaints, email privacy@snapthere.app or use the contact page at https://snapthere.app/contact.',
      ],
    },
    {
      heading: '2. Data We Collect',
      paragraphs: ['Depending on how you use the Service, we may collect the following categories of data:'],
      bullets: [
        'OAuth profile data: your name, email address, profile image, provider name, and provider user identifier. When you sign in with a third-party provider, we also store OAuth account records and token fields needed to maintain the connection.',
        'Account and session data: your language preference (stored in the `locale` cookie), session cookies, and CSRF cookies used by the authentication system.',
        'Uploaded photos, prompts, and selected locations: the photo you upload, any prompt text, and the selected place name, address text, and latitude/longitude coordinates.',
        'Generated content and usage data: generated image data, the prompt and location associated with it, creation time, and daily usage counts.',
        'Technical and log data: IP address, user agent, timestamps, request metadata, and error logs processed by our hosting provider for security, debugging, and reliability.',
        'Analytics data: aggregated visit and performance data from Vercel Analytics. Depending on configuration, analytics may use cookies or similar identifiers.',
        'Support communications: the content of messages you send to us and the contact details you include.',
      ],
    },
    {
      heading: '3. How We Use Your Data',
      paragraphs: ['We use personal data to:'],
      bullets: [
        'authenticate you and maintain your account;',
        'generate travel-style images from your uploaded photo and selected location;',
        'store generated images in your gallery and render pages you choose to share;',
        'enforce daily usage limits, prevent abuse, and protect the Service;',
        'respond to support, privacy, and deletion requests;',
        'monitor performance, debug errors, and improve the Service;',
        'comply with legal obligations and enforce our Terms of Service.',
      ],
    },
    {
      heading: '4. Legal Bases for Processing',
      paragraphs: [
        'Where the GDPR or UK GDPR applies, we rely on the following legal bases: performance of a contract (providing the Service you request), legitimate interests (security, abuse prevention, service improvement, and defending legal claims), consent (where we ask for it, such as optional analytics or communications), and legal obligation (where we must retain or disclose data).',
        'Where consent is the legal basis, you may withdraw it at any time without affecting the lawfulness of processing before withdrawal.',
      ],
    },
    {
      heading: '5. How We Share Data',
      paragraphs: [
        'We do not sell your personal data. We share data with service providers that help us operate the Service, including:',
      ],
      bullets: [
        'Google, for OAuth sign-in and AI image generation through Google Gemini;',
        'Twitter/X, for OAuth sign-in;',
        'Mapbox, for maps and geocoding when you select a location;',
        'Vercel, for hosting and analytics;',
        'Resend, if email magic-link sign-in is enabled;',
        'Cloudinary or Amazon S3, if an external image-storage provider is configured.',
      ],
    },
    {
      heading: '6. International Transfers',
      paragraphs: [
        'Our service providers may process personal data in countries other than your own. Where required, we rely on contractual safeguards such as standard contractual clauses or other lawful transfer mechanisms. You can contact us for more information about the safeguards used.',
      ],
    },
    {
      heading: '7. Public Sharing and Gallery Links',
      paragraphs: [
        'When you share an image, the public gallery page can be accessed by anyone who has the link, including the image and its location text. Search engines are instructed not to index these pages, but that does not make the page private. Do not share images or location details that you consider sensitive or confidential.',
      ],
    },
    {
      heading: '8. Data Retention',
      paragraphs: [
        'We retain account data for as long as your account remains active. Generated images are retained until you delete them or delete your account. Uploaded photos are processed to generate an image and are not persisted by our application as original files. Technical logs and backups are retained for a limited period as needed for security, operations, and legal compliance.',
        'We do not set a fixed retention period for every category because retention depends on operational needs and legal requirements. When data is no longer needed, we delete or anonymize it.',
      ],
    },
    {
      heading: '9. Account and Data Deletion',
      paragraphs: [
        'You can delete your account from the settings page by choosing Settings, then Delete Account. Account deletion removes your generated image records, daily usage records, OAuth account records, sessions, and user record in a single transaction.',
        'Deleting a single image removes its database record and attempts to delete the corresponding local file. Generated images stored as data URLs, or images held by an external storage provider, may not have a separate local file to remove.',
        'Some residual backups or historical files may remain for a limited storage period and may not be removable immediately. You can also email privacy@snapthere.app to request deletion or ask questions. Deletion is irreversible, and deleted content cannot be restored.',
      ],
    },
    {
      heading: '10. Your Rights',
      paragraphs: [
        'Depending on your jurisdiction, you may have the right to access, correct, delete, restrict, or object to the processing of your personal data, to receive a portable copy of the data you provided, to withdraw consent, and to lodge a complaint with a supervisory authority.',
        'To exercise these rights, email privacy@snapthere.app. We may need to verify your identity before acting on a request. You also have the right to complain to your local data protection authority.',
      ],
    },
    {
      heading: '11. Children',
      paragraphs: [
        'The Service is not directed to children under 13, and we do not knowingly collect personal data from children under 13. If you believe a child has provided personal data to us, please contact privacy@snapthere.app and we will take appropriate steps to delete it.',
      ],
    },
    {
      heading: '12. Security',
      paragraphs: [
        'We use technical and organizational measures designed to protect personal data, including encryption in transit (TLS), access controls, and least-privilege practices. No method of transmission or storage is completely secure, and we cannot guarantee absolute security.',
      ],
    },
    {
      heading: '13. Changes to This Policy',
      paragraphs: [
        'We may update this Privacy Policy from time to time. We will post the updated policy on this page with a new effective date and, where appropriate, provide additional notice. Your continued use of the Service after the effective date means you accept the updated policy.',
      ],
    },
    {
      heading: '14. Contact',
      paragraphs: [
        'For privacy questions or requests, email privacy@snapthere.app or visit https://snapthere.app/contact.',
      ],
    },
  ],
};

const zhPrivacy: LegalDoc = {
  title: '隐私政策',
  effectiveDate: formatEffectiveDate('zh'),
  intro: [
    '本隐私政策说明 SnapThere（“我们”）在您使用 https://snapthere.app 及相关服务（“本服务”）时如何收集、使用和共享个人数据。',
    '我们是本政策所述个人数据的控制者。如您有疑问或希望行使权利，请通过 privacy@snapthere.app 联系我们。',
  ],
  sections: [
    {
      heading: '1. 我们是谁以及如何联系我们',
      paragraphs: [
        'SnapThere 运营位于 https://snapthere.app 的 AI 旅行图片生成服务。有关隐私的问题、数据请求或投诉，请发送邮件至 privacy@snapthere.app，或通过 https://snapthere.app/contact 联系页面与我们联系。',
      ],
    },
    {
      heading: '2. 我们收集的数据',
      paragraphs: ['根据您使用本服务的方式，我们可能收集以下类别的数据：'],
      bullets: [
        'OAuth 资料：您的姓名、电子邮箱、头像、提供商名称及提供商用户标识。当您使用第三方提供商登录时，我们还会保存维持连接所需的 OAuth 账户记录和令牌字段。',
        '账号与会话数据：您的语言偏好（保存在 `locale` Cookie 中）、会话 Cookie，以及身份验证系统使用的 CSRF Cookie。',
        '上传照片、提示词与所选地点：您上传的照片、任何提示词文本，以及所选地点的名称、地址文本和经纬度坐标。',
        '生成内容与使用数据：生成的图片数据、与之关联的提示词和地点、创建时间以及每日使用次数。',
        '技术与日志数据：IP 地址、User-Agent、时间戳、请求元数据，以及托管提供商为安全、调试和可靠性目的处理的错误日志。',
        '分析数据：来自 Vercel Analytics 的聚合访问与性能数据。根据配置不同，分析功能可能使用 Cookie 或类似标识符。',
        '支持沟通：您发送给我们的消息内容及其中包含的联系方式。',
      ],
    },
    {
      heading: '3. 我们如何使用您的数据',
      paragraphs: ['我们将个人数据用于：'],
      bullets: [
        '对您进行身份验证并维护您的账号；',
        '根据您上传的照片和选择的地点生成旅行风格图片；',
        '将生成的图片保存到您的图库，并渲染您选择分享的页面；',
        '执行每日使用额度、防止滥用并保护本服务；',
        '回复支持、隐私和删除请求；',
        '监控性能、调试错误并改进本服务；',
        '遵守法律义务并执行我们的服务条款。',
      ],
    },
    {
      heading: '4. 处理的法律依据',
      paragraphs: [
        '在适用 GDPR 或英国 GDPR 的情况下，我们依据以下法律基础处理数据：履行合同（提供您请求的服务）、正当利益（安全、防滥用、服务改进及抗辩法律主张）、同意（在我们征求同意时，例如可选的分析或通信），以及法律义务（我们必须保留或披露数据时）。',
        '如果处理基于同意，您可以随时撤回同意，且不影响撤回前处理的合法性。',
      ],
    },
    {
      heading: '5. 我们如何共享数据',
      paragraphs: [
        '我们不会出售您的个人数据。我们与协助运营本服务的服务提供商共享数据，包括：',
      ],
      bullets: [
        'Google：用于 OAuth 登录及通过 Google Gemini 进行 AI 图片生成；',
        'Twitter/X：用于 OAuth 登录；',
        'Mapbox：在您选择地点时用于地图与地理编码；',
        'Vercel：用于托管与分析；',
        'Resend：如果启用了邮件魔法链接登录；',
        'Cloudinary 或 Amazon S3：如果配置了外部图片存储提供商。',
      ],
    },
    {
      heading: '6. 国际传输',
      paragraphs: [
        '我们的服务提供商可能在您所在国家以外的地区处理个人数据。在需要时，我们依据标准合同条款或其他合法传输机制等合同保障措施进行传输。您可以联系我们了解所采用保障措施的更多信息。',
      ],
    },
    {
      heading: '7. 公开分享与图库链接',
      paragraphs: [
        '当您分享图片时，任何获得链接的人都可以访问公开图库页面，包括图片及其地点文本。我们会指示搜索引擎不要索引这些页面，但这并不意味着页面是私密的。请勿分享您认为敏感或机密的图片或位置信息。',
      ],
    },
    {
      heading: '8. 数据保留',
      paragraphs: [
        '在您的账号保持活跃期间，我们会保留账号数据。生成的图片会保留至您删除该图片或删除账号。上传的照片仅用于生成图片进行处理，我们的应用不会将其作为原始文件持久保存。技术日志和备份会在安全、运营和法律合规所需的有限期限内保留。',
        '我们不会为每个类别设定固定保留期限，因为保留时间取决于运营需要和法律要求。当数据不再需要时，我们会将其删除或匿名化。',
      ],
    },
    {
      heading: '9. 账号与数据删除',
      paragraphs: [
        '您可以在设置页面选择“设置”，然后选择“删除账户”来删除账号。删除账号会在一个事务中删除您的生成图片记录、每日用量记录、OAuth 账户记录、会话和用户记录。',
        '删除单张图片会删除其数据库记录，并尝试删除相应的本地文件。以 data URL 形式保存的生成图片，或由外部存储提供商保存的图片，可能没有单独的本地文件可删除。',
        '部分残留备份或历史文件可能在有限的存储期限内保留，无法立即清除。您也可以发送邮件至 privacy@snapthere.app 请求删除或咨询。删除不可逆，已删除的内容无法恢复。',
      ],
    },
    {
      heading: '10. 您的权利',
      paragraphs: [
        '根据您所在司法辖区的规定，您可能有权访问、更正、删除、限制或反对处理您的个人数据，获取您所提供数据的可携带副本，撤回同意，以及向监管机构投诉。',
        '如需行使这些权利，请发送邮件至 privacy@snapthere.app。在处理请求前，我们可能需要验证您的身份。您也有权向当地数据保护机构投诉。',
      ],
    },
    {
      heading: '11. 儿童',
      paragraphs: [
        '本服务不面向未满 13 周岁的儿童，我们不会在知情的情况下收集未满 13 周岁儿童的个人数据。如果您认为有儿童向我们提供了个人数据，请通过 privacy@snapthere.app 联系我们，我们将采取适当措施予以删除。',
      ],
    },
    {
      heading: '12. 安全',
      paragraphs: [
        '我们采取旨在保护个人数据的技术和组织措施，包括传输加密（TLS）、访问控制和最小权限实践。任何传输或存储方式都无法做到绝对安全，我们无法保证绝对安全。',
      ],
    },
    {
      heading: '13. 政策变更',
      paragraphs: [
        '我们可能不时更新本隐私政策。更新后，我们会在本页面发布新版本并标注新的生效日期，并在适当情况下提供额外通知。生效日期后您继续使用本服务，即表示您接受更新后的政策。',
      ],
    },
    {
      heading: '14. 联系方式',
      paragraphs: [
        '有关隐私的问题或请求，请发送邮件至 privacy@snapthere.app，或访问 https://snapthere.app/contact。',
      ],
    },
  ],
};

const enContact: ContactDoc = {
  title: 'Contact Us',
  effectiveDate: formatEffectiveDate('en'),
  supportEmail: SUPPORT_EMAIL,
  privacyEmail: PRIVACY_EMAIL,
  supportLabel: 'Support',
  privacyLabel: 'Privacy',
  responseNote: 'We usually respond within 2 business days. Response times are estimates, not a guaranteed service level.',
  intro: [
    'We are here to help with account, privacy, and sign-in questions about SnapThere at https://snapthere.app.',
    'Choose the address below that matches your request so it reaches the right person.',
  ],
  sections: [
    {
      heading: '1. Support and Privacy Requests',
      paragraphs: ['Use the following addresses:'],
      bullets: [
        'support@snapthere.app for general product questions, account help, and sign-in problems;',
        'privacy@snapthere.app for privacy questions, access or correction requests, and data or account deletion requests.',
      ],
    },
    {
      heading: '2. Delete Your Account or Data',
      paragraphs: [
        'If you can sign in, open Settings, then choose Delete Account. This removes your generated image records, daily usage records, OAuth account records, sessions, and user record.',
        'If you cannot sign in, email privacy@snapthere.app from the address linked to your account, or include your account email and sign-in provider so we can locate the account. Some residual backups or historical files may remain for a limited storage period.',
      ],
    },
    {
      heading: '3. Sign-In Help',
      paragraphs: [
        'If sign-in fails, please include as much of the following as you can:',
      ],
      bullets: [
        'the error code shown on the error page (for example, AccessDenied or Configuration);',
        'the sign-in provider (Google, Twitter/X, or email);',
        'the approximate time of the attempt and your time zone;',
        'the browser and device you used, and whether you tried another browser;',
        'the steps that led to the error.',
        'Do not send passwords, OAuth tokens, or other secrets.',
      ],
    },
    {
      heading: '4. Response Times',
      paragraphs: [
        'We usually respond within 2 business days. This is an estimate rather than a guaranteed service level. For security issues, please mark your message with "Security" so we can prioritize it.',
      ],
    },
    {
      heading: '5. Other Resources',
      paragraphs: [
        'Read our Terms of Service at https://snapthere.app/terms and our Privacy Policy at https://snapthere.app/privacy. To sign in, visit https://snapthere.app/auth/signin. To return to the homepage, visit https://snapthere.app.',
      ],
    },
  ],
};

const zhContact: ContactDoc = {
  title: '联系我们',
  effectiveDate: formatEffectiveDate('zh'),
  supportEmail: SUPPORT_EMAIL,
  privacyEmail: PRIVACY_EMAIL,
  supportLabel: '支持',
  privacyLabel: '隐私',
  responseNote: '我们通常在 2 个工作日内回复。回复时间为预估，不构成服务级别承诺。',
  intro: [
    '我们随时为您解答有关 https://snapthere.app 上 SnapThere 的账号、隐私和登录问题。',
    '请根据您的请求类型选择下方对应的邮箱，以便转达给合适的处理人员。',
  ],
  sections: [
    {
      heading: '1. 支持与隐私请求',
      paragraphs: ['请使用以下邮箱：'],
      bullets: [
        'support@snapthere.app：一般产品问题、账号帮助和登录问题；',
        'privacy@snapthere.app：隐私问题、访问或更正请求，以及数据或账号删除请求。',
      ],
    },
    {
      heading: '2. 删除账号或数据',
      paragraphs: [
        '如果您可以登录，请打开“设置”，然后选择“删除账户”。这将删除您的生成图片记录、每日用量记录、OAuth 账户记录、会话和用户记录。',
        '如果您无法登录，请使用与账号关联的邮箱发送邮件至 privacy@snapthere.app，或在邮件中说明账号邮箱和登录提供商，以便我们定位账号。部分残留备份或历史文件可能在有限的存储期限内保留。',
      ],
    },
    {
      heading: '3. 登录问题排查',
      paragraphs: ['如果登录失败，请尽量提供以下信息：'],
      bullets: [
        '错误页面显示的错误代码（例如 AccessDenied 或 Configuration）；',
        '登录提供商（Google、Twitter/X 或邮箱）；',
        '尝试登录的大致时间和您所在的时区；',
        '您使用的浏览器和设备，以及是否尝试过其他浏览器；',
        '导致错误的具体操作步骤。',
        '请勿发送密码、OAuth 令牌或其他机密信息。',
      ],
    },
    {
      heading: '4. 回复时间',
      paragraphs: [
        '我们通常在 2 个工作日内回复。这是预估时间，并非服务级别承诺。如果涉及安全问题，请在邮件标题中标注“Security”，以便我们优先处理。',
      ],
    },
    {
      heading: '5. 其他资源',
      paragraphs: [
        '请阅读我们的服务条款 https://snapthere.app/terms 和隐私政策 https://snapthere.app/privacy。如需登录，请访问 https://snapthere.app/auth/signin。如需返回首页，请访问 https://snapthere.app。',
      ],
    },
  ],
};

export const legalContent: Record<
  Locale,
  {
    ui: LegalUi;
    terms: LegalDoc;
    privacy: LegalDoc;
    contact: ContactDoc;
  }
> = {
  en: {
    ui: {
      backHome: 'Back to Home',
      footerTerms: 'Terms of Service',
      footerPrivacy: 'Privacy Policy',
      footerContact: 'Contact Us',
      footerNavLabel: 'Legal',
      relatedLinksLabel: 'Related links',
      signIn: 'Sign in',
      copyright: '© 2026 SnapThere. All rights reserved.',
    },
    terms: enTerms,
    privacy: enPrivacy,
    contact: enContact,
  },
  zh: {
    ui: {
      backHome: '返回首页',
      footerTerms: '服务条款',
      footerPrivacy: '隐私政策',
      footerContact: '联系我们',
      footerNavLabel: '法律信息',
      relatedLinksLabel: '相关链接',
      signIn: '登录',
      copyright: '© 2026 SnapThere。保留所有权利。',
    },
    terms: zhTerms,
    privacy: zhPrivacy,
    contact: zhContact,
  },
};
