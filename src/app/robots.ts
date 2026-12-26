import { MetadataRoute } from 'next';

const DISALLOWED = [
    '/admin/',
    '/admin-new/',
    '/tourist/',
    '/api/',
];

const AI_ALLOWED_PATHS = [
    '/',
    '/activities/',
    '/blog/',
    '/destinations/',
    '/plans/',
    '/custom-plan',
    '/llms.txt',
    '/llms-full.txt',
    '/blog/feed.xml',
    '/blog/rss.xml',
];

export default function robots(): MetadataRoute.Robots {
    return {
        rules: [
            {
                userAgent: '*',
                allow: '/',
                disallow: DISALLOWED,
            },
            {
                userAgent: [
                    // OpenAI / ChatGPT
                    'GPTBot',
                    'OAI-SearchBot',
                    'ChatGPT-User',
                    // Google / Gemini
                    'Googlebot',
                    'Google-Extended',
                    'GoogleOther',
                    // Anthropic / Claude
                    'ClaudeBot',
                    'Claude-Web',
                    'Claude-SearchBot',
                    'Claude-User',
                    'anthropic-ai',
                    // xAI / Grok
                    'GrokBot',
                    'xAI-Bot',
                    // DeepSeek
                    'DeepSeekBot',
                    // Perplexity
                    'PerplexityBot',
                    'Perplexity-User',
                    // Microsoft / Bing / Copilot
                    'Bingbot',
                    'BingPreview',
                    // Meta AI
                    'Meta-ExternalAgent',
                    'Meta-ExternalFetcher',
                    'FacebookBot',
                    // Apple Intelligence
                    'Applebot',
                    'Applebot-Extended',
                    // Other AI search & training crawlers
                    'MistralAI-User',
                    'cohere-ai',
                    'DuckAssistBot',
                    'CCBot',
                    'YouBot',
                    'Amazonbot',
                    'Bytespider',
                ],
                allow: AI_ALLOWED_PATHS,
                disallow: DISALLOWED,
            },
        ],
        sitemap: 'https://www.nilathra.com/sitemap.xml',
    };
}
