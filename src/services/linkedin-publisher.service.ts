import { LinkedInConnectionStatusDTO, LinkedInPostDraftDTO } from '@/dtos/ai-workforce.dto';

const LINKEDIN_API_VERSION = '202504';

export class LinkedInPublisherService {
  static getConnectionStatus(): LinkedInConnectionStatusDTO {
    const token = process.env.LINKEDIN_ACCESS_TOKEN?.trim() || '';
    const orgUrn = process.env.LINKEDIN_ORG_URN?.trim() || '';
    const webhookUrl = process.env.LINKEDIN_WEBHOOK_URL?.trim() || '';

    const directApiConfigured = Boolean(token && orgUrn.startsWith('urn:li:organization:'));
    const webhookConfigured = Boolean(webhookUrl);

    return {
      directApiConfigured,
      webhookConfigured,
      organizationUrn: orgUrn || null,
      mode: directApiConfigured ? 'direct_api' : webhookConfigured ? 'webhook' : 'draft_only',
    };
  }

  /**
   * Converts ASCII letters and digits into Unicode Mathematical Sans-Serif Bold
   * so hooks render bold natively on LinkedIn (which ignores Markdown/HTML).
   */
  static toLinkedInBold(text: string): string {
    const cleaned = text.replace(/\*\*/g, '');
    let out = '';
    for (const ch of cleaned) {
      const code = ch.codePointAt(0)!;
      if (code >= 65 && code <= 90) {
        out += String.fromCodePoint(0x1d5d4 + (code - 65)); // A-Z -> 𝗔-𝗭
      } else if (code >= 97 && code <= 122) {
        out += String.fromCodePoint(0x1d5ee + (code - 97)); // a-z -> 𝗮-𝘇
      } else if (code >= 48 && code <= 57) {
        out += String.fromCodePoint(0x1d7ec + (code - 48)); // 0-9 -> 𝟬-𝟵
      } else {
        out += ch;
      }
    }
    return out;
  }

  static buildFullCommentary(draft: LinkedInPostDraftDTO): string {
    const tags = (draft.hashtags || [])
      .map((t) => (t.startsWith('#') ? t : `#${t.replace(/\s+/g, '')}`))
      .join(' ');

    const boldHook = draft.hook?.trim() ? this.toLinkedInBold(draft.hook.trim()) : '';

    return [boldHook, draft.body?.trim(), tags].filter(Boolean).join('\n\n').trim();
  }

  /**
   * Publishes a post exclusively to the Nilathra Collection LinkedIn Company Page
   * (urn:li:organization:...) via Direct LinkedIn REST Posts API or optional Webhook.
   */
  static async publishToCompanyPage(draft: LinkedInPostDraftDTO): Promise<{
    published: boolean;
    channel: 'direct_api' | 'webhook';
    postUrn: string;
  }> {
    const status = this.getConnectionStatus();
    const commentary = this.buildFullCommentary(draft);
    if (!commentary) {
      throw new Error('LinkedIn post content is empty.');
    }

    // 1. Direct LinkedIn Organization API (Company Page only)
    if (status.directApiConfigured) {
      const token = process.env.LINKEDIN_ACCESS_TOKEN!.trim();
      const orgUrn = process.env.LINKEDIN_ORG_URN!.trim();

      if (!orgUrn.startsWith('urn:li:organization:')) {
        throw new Error('LINKEDIN_ORG_URN must be a Company Page URN (urn:li:organization:<id>).');
      }

      const payload: Record<string, any> = {
        author: orgUrn,
        commentary,
        visibility: 'PUBLIC',
        distribution: {
          feedDistribution: 'MAIN_FEED',
          targetEntities: [],
          thirdPartyDistributionChannels: [],
        },
        lifecycleState: 'PUBLISHED',
        isReshareDisabledByAuthor: false,
      };

      if (draft.linkUrl && draft.linkUrl.startsWith('http')) {
        payload.content = {
          article: {
            source: draft.linkUrl,
            title: draft.linkTitle || draft.title || 'Nilathra Collection',
            description: draft.hook || '',
          },
        };
      }

      const res = await fetch('https://api.linkedin.com/rest/posts', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          'X-Restli-Protocol-Version': '2.0.0',
          'LinkedIn-Version': LINKEDIN_API_VERSION,
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        throw new Error(`LinkedIn API error (${res.status}): ${errBody || res.statusText}`);
      }

      const postUrn = res.headers.get('x-restli-id') || `linkedin-org-post-${Date.now()}`;
      return { published: true, channel: 'direct_api', postUrn };
    }

    // 2. Webhook fallback (Make.com / Zapier / Buffer -> Nilathra Company Page)
    if (status.webhookConfigured) {
      const webhookUrl = process.env.LINKEDIN_WEBHOOK_URL!.trim();
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          target: 'company_page',
          company: 'Nilathra Collection',
          title: draft.title,
          commentary,
          hook: draft.hook,
          body: draft.body,
          hashtags: draft.hashtags,
          linkUrl: draft.linkUrl || 'https://www.nilathra.com',
          imageUrl: draft.imageUrl
            ? (draft.imageUrl.startsWith('http') ? draft.imageUrl : `https://www.nilathra.com${draft.imageUrl}`)
            : null,
        }),
      });

      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        throw new Error(`LinkedIn Webhook error (${res.status}): ${errBody || res.statusText}`);
      }

      return {
        published: true,
        channel: 'webhook',
        postUrn: `webhook-${Date.now()}`,
      };
    }

    throw new Error(
      'LinkedIn Company Page credentials are not configured yet. Add LINKEDIN_ACCESS_TOKEN + LINKEDIN_ORG_URN (urn:li:organization:...) OR LINKEDIN_WEBHOOK_URL to your environment variables.'
    );
  }
}
