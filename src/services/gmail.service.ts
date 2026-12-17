import { google } from 'googleapis';
import { createAdminClient } from '@/utils/supabase/admin';

export interface GmailAttachmentMeta {
    attachmentId: string;
    filename: string;
    mimeType: string;
    size: number;
    isInline?: boolean;
}

export interface GmailMessage {
    id: string;
    threadId: string;
    snippet: string;
    internalDate: string;
    subject: string;
    from: string;
    to: string;
    cc?: string;
    replyTo?: string;
    deliveredTo?: string;
    date: string;
    isUnread: boolean;
    bodyHtml?: string;
    bodyText?: string;
    messageIdHeader?: string;
    referencesHeader?: string;
    attachments?: GmailAttachmentMeta[];
}

export class GmailService {
    private oauth2Client;
    private gmail;

    constructor() {
        // Initialize the OAuth2 client
        // You will need to set these in your .env.local file:
        // GOOGLE_CLIENT_ID
        // GOOGLE_CLIENT_SECRET
        // GOOGLE_REFRESH_TOKEN
        this.oauth2Client = new google.auth.OAuth2(
            process.env.GOOGLE_CLIENT_ID,
            process.env.GOOGLE_CLIENT_SECRET,
            // A redirect URI is required by the constructor but not used for server-to-server with a refresh token
            'https://developers.google.com/oauthplayground'
        );

        // Set the refresh token
        this.oauth2Client.setCredentials({
            refresh_token: process.env.GOOGLE_REFRESH_TOKEN
        });

        // Initialize the Gmail API client
        this.gmail = google.gmail({ version: 'v1', auth: this.oauth2Client });
    }

    /**
     * Get a list of recent emails
     */
    async getRecentEmails(maxResults = 20): Promise<GmailMessage[]> {
        try {
            // Check if credentials exist before making API call
            if (!process.env.GOOGLE_REFRESH_TOKEN) {
                console.warn("Gmail API not configured: GOOGLE_REFRESH_TOKEN missing.");
                return [];
            }

            const response = await this.gmail.users.messages.list({
                userId: 'me',
                maxResults,
                q: '-in:chats to:@nilathra.com -to:admin@nilathra.com -to:champikanirosh@gmail.com', // Filter to only show emails forwarded via the @nilathra.com domain, excluding specific addresses
            });

            const messages = response.data.messages || [];
            if (messages.length === 0) return [];

            // Fetch details for each message
            const detailedMessages = await Promise.all(
                messages.map((msg) => this.getMessageDetails(msg.id!))
            );

            // Filter out nulls, apply strict recipient rules, and sort by date descending
            return detailedMessages
                .filter((msg): msg is GmailMessage => msg !== null)
                .filter(msg => {
                    const toLower = msg.to.toLowerCase();
                    return toLower.includes('@nilathra.com') && 
                           !toLower.includes('admin@nilathra.com') && 
                           !toLower.includes('champikanirosh@gmail.com');
                })
                .sort((a, b) => Number(b.internalDate) - Number(a.internalDate));
                
        } catch (error) {
            console.error('Error fetching recent emails:', error);
            return [];
        }
    }

    /**
     * Get details for a specific message
     */
    async getMessageDetails(messageId: string): Promise<GmailMessage | null> {
        try {
            const response = await this.gmail.users.messages.get({
                userId: 'me',
                id: messageId,
                format: 'full', // Request full format to get headers and body
            });

            const data = response.data;
            const headers = data.payload?.headers || [];

            // Extract specific headers
            const subject = headers.find(h => h.name?.toLowerCase() === 'subject')?.value || '(No Subject)';
            const from = headers.find(h => h.name?.toLowerCase() === 'from')?.value || 'Unknown Sender';
            const to = headers.find(h => h.name?.toLowerCase() === 'to')?.value || '';
            const cc = headers.find(h => h.name?.toLowerCase() === 'cc')?.value || '';
            const replyTo = headers.find(h => h.name?.toLowerCase() === 'reply-to')?.value || '';
            const deliveredTo = headers.find(h => h.name?.toLowerCase() === 'delivered-to')?.value || headers.find(h => h.name?.toLowerCase() === 'x-original-to')?.value || '';
            const date = headers.find(h => h.name?.toLowerCase() === 'date')?.value || '';
            const messageIdHeader = headers.find(h => h.name?.toLowerCase() === 'message-id')?.value || '';
            const referencesHeader = headers.find(h => h.name?.toLowerCase() === 'references')?.value || '';

            // Determine if unread
            const isUnread = data.labelIds?.includes('UNREAD') || false;

            // Extract body parts and attachments (can be nested in multipart emails)
            let bodyHtml = '';
            let bodyText = '';
            const attachments: GmailAttachmentMeta[] = [];

            const extractBody = (part: any) => {
                const mime = String(part.mimeType || '').toLowerCase();
                const filename = String(part.filename || '').trim();
                const attachmentId = part.body?.attachmentId ? String(part.body.attachmentId) : '';
                const size = Number(part.body?.size || 0);
                const partHeaders = Array.isArray(part.headers) ? part.headers : [];
                const disp = String(
                    partHeaders.find((h: any) => h.name?.toLowerCase() === 'content-disposition')?.value || ''
                ).toLowerCase();
                const isInline = disp.includes('inline') && !disp.includes('attachment');

                if (mime === 'text/plain' && part.body?.data && !filename) {
                    bodyText += Buffer.from(part.body.data, 'base64').toString('utf-8');
                } else if (mime === 'text/html' && part.body?.data && !filename) {
                    bodyHtml += Buffer.from(part.body.data, 'base64').toString('utf-8');
                } else if (attachmentId && (filename || mime.startsWith('image/') || mime.startsWith('application/'))) {
                    // Skip tiny inline email-signature icons (< 4 KB)
                    const isTinySignatureIcon = isInline && mime.startsWith('image/') && size > 0 && size < 4096;
                    if (!isTinySignatureIcon) {
                        attachments.push({
                            attachmentId,
                            filename: filename || `attachment.${mime.split('/')[1] || 'bin'}`,
                            mimeType: mime || 'application/octet-stream',
                            size,
                            isInline,
                        });
                    }
                }

                if (Array.isArray(part.parts)) {
                    part.parts.forEach(extractBody);
                }
            };

            if (data.payload) {
                extractBody(data.payload);
            }

            return {
                id: data.id!,
                threadId: data.threadId!,
                snippet: data.snippet || '',
                internalDate: data.internalDate || '0',
                subject,
                from,
                to,
                cc,
                replyTo,
                deliveredTo,
                date,
                isUnread,
                bodyHtml,
                bodyText,
                messageIdHeader,
                referencesHeader,
                attachments,
            };
        } catch (error) {
            console.error(`Error fetching message details for ${messageId}:`, error);
            return null;
        }
    }

    /**
     * Downloads a Gmail message attachment binary via Gmail API.
     */
    async downloadAttachment(messageId: string, attachmentId: string): Promise<Buffer | null> {
        try {
            const res = await this.gmail.users.messages.attachments.get({
                userId: 'me',
                messageId,
                id: attachmentId,
            });
            const data = res.data?.data;
            if (!data) return null;
            const b64 = data.replace(/-/g, '+').replace(/_/g, '/');
            return Buffer.from(b64, 'base64');
        } catch (error) {
            console.error(`Error downloading Gmail attachment ${attachmentId} for ${messageId}:`, error);
            return null;
        }
    }

    /**
     * Downloads up to 8 real attachments from a Gmail message and uploads them permanently
     * to Supabase Storage (email-attachments/) so they display inline in AI Workforce.
     */
    async downloadAndStoreAttachments(
        message: GmailMessage
    ): Promise<{ url: string; filename: string; mimeType: string; isImage: boolean }[]> {
        const list = (message.attachments || []).slice(0, 8);
        if (list.length === 0) return [];

        const db = createAdminClient();
        const stored: { url: string; filename: string; mimeType: string; isImage: boolean }[] = [];

        for (const att of list) {
            if (att.size > 15 * 1024 * 1024) continue;
            const buffer = await this.downloadAttachment(message.id, att.attachmentId);
            if (!buffer || buffer.length === 0 || buffer.length > 15 * 1024 * 1024) continue;

            const safeExt = att.filename.includes('.')
                ? att.filename.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'bin'
                : (att.mimeType.split('/')[1]?.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'bin');
            const filePath = `email-attachments/${Date.now()}_${Math.random().toString(36).slice(2, 10)}.${safeExt}`;

            const { error: uploadErr } = await db.storage
                .from('payment-proofs')
                .upload(filePath, buffer, {
                    contentType: att.mimeType || 'application/octet-stream',
                    cacheControl: '31536000',
                    upsert: false,
                });

            if (uploadErr) {
                console.error(`Failed to store email attachment ${att.filename}:`, uploadErr.message);
                continue;
            }

            const { data: pub } = db.storage.from('payment-proofs').getPublicUrl(filePath);
            if (pub?.publicUrl) {
                const lowerName = att.filename.toLowerCase();
                const isImage =
                    att.mimeType.startsWith('image/') ||
                    /\.(jpg|jpeg|png|webp|gif|avif)$/i.test(lowerName);
                stored.push({
                    url: pub.publicUrl,
                    filename: att.filename,
                    mimeType: att.mimeType,
                    isImage,
                });
            }
        }

        return stored;
    }

    /**
     * Mark an email as read
     */
    async markAsRead(messageId: string): Promise<boolean> {
        try {
            await this.gmail.users.messages.modify({
                userId: 'me',
                id: messageId,
                requestBody: {
                    removeLabelIds: ['UNREAD']
                }
            });
            return true;
        } catch (error) {
            console.error(`Error marking message ${messageId} as read:`, error);
            return false;
        }
    }

    /**
     * Reply to an email
     */
    async replyToEmail(threadId: string, to: string, subject: string, originalMessageId: string, replyHtml: string): Promise<boolean> {
        try {
            // Ensure subject has Re:
            const replySubject = subject.toLowerCase().startsWith('re:') ? subject : `Re: ${subject}`;
            const utf8Subject = `=?utf-8?B?${Buffer.from(replySubject).toString('base64')}?=`;
            
            const messageParts = [
                `To: ${to}`,
                `Subject: ${utf8Subject}`,
                'Content-Type: text/html; charset=utf-8',
                'MIME-Version: 1.0'
            ];
            
            if (originalMessageId) {
                messageParts.push(`In-Reply-To: ${originalMessageId}`);
                messageParts.push(`References: ${originalMessageId}`);
            }
            
            messageParts.push('', replyHtml);
            const message = messageParts.join('\n');

            // Base64url encode
            const encodedMessage = Buffer.from(message)
                .toString('base64')
                .replace(/\+/g, '-')
                .replace(/\//g, '_')
                .replace(/=+$/, '');

            await this.gmail.users.messages.send({
                userId: 'me',
                requestBody: {
                    raw: encodedMessage,
                    threadId: threadId
                }
            });

            return true;
        } catch (error) {
            console.error('Error replying to email:', error);
            return false;
        }
    }

    /**
     * Fetch recent inbound emails addressed directly TO @nilathra.com (via Cloudflare -> Gmail),
     * ignoring CC-only emails, our own sent messages, drafts, spam, trash, and threads
     * where we have already sent a reply after the inbound message.
     */
    async getRecentInboundForSpoc(maxResults = 15, unreadOnly = false): Promise<GmailMessage[]> {
        if (!process.env.GOOGLE_REFRESH_TOKEN) {
            throw new Error('Gmail API is not configured (GOOGLE_REFRESH_TOKEN is missing).');
        }

        const queryParts = [
            '-in:sent',
            '-in:drafts',
            '-in:chats',
            '-in:trash',
            '-in:spam',
            'to:@nilathra.com',
        ];
        if (unreadOnly) {
            queryParts.push('is:unread');
        }

        // Fetch a wider candidate window so filtering out CC-only / already-replied threads still returns enough items
        const fetchLimit = Math.min(Math.max(maxResults * 3, 25), 50);
        const response = await this.gmail.users.messages.list({
            userId: 'me',
            maxResults: fetchLimit,
            q: queryParts.join(' '),
        });

        const messages = response.data.messages || [];
        if (messages.length === 0) return [];

        const detailed = await Promise.all(
            messages.map((m) => this.getMessageDetails(m.id!))
        );

        const directInbound = detailed
            .filter((msg): msg is GmailMessage => msg !== null)
            .filter((msg) => {
                // Skip messages authored by our own domain or mailer-daemon bounces
                const fromLower = (msg.from || '').toLowerCase();
                if (fromLower.includes('@nilathra.com')) return false;
                if (fromLower.includes('mailer-daemon@') || fromLower.includes('postmaster@')) return false;

                // Strictly require @nilathra.com in the To: header (ignore CC-only emails)
                const toLower = (msg.to || '').toLowerCase();
                if (!toLower.includes('@nilathra.com')) return false;

                return true;
            })
            .sort((a, b) => Number(b.internalDate) - Number(a.internalDate));

        // Keep only the latest inbound message per thread
        const latestByThread = new Map<string, GmailMessage>();
        for (const msg of directInbound) {
            if (!latestByThread.has(msg.threadId)) {
                latestByThread.set(msg.threadId, msg);
            }
        }

        // Exclude threads where we have already replied after this inbound email
        const candidates = Array.from(latestByThread.values());
        const repliedChecks = await Promise.all(
            candidates.map(async (msg) => {
                const alreadyReplied = await this.hasOurReplyAfterMessage(msg.threadId, Number(msg.internalDate || 0));
                return { msg, alreadyReplied };
            })
        );

        return repliedChecks
            .filter((item) => !item.alreadyReplied)
            .map((item) => item.msg)
            .slice(0, maxResults);
    }

    /**
     * Checks whether any message in the Gmail thread sent AFTER `inboundInternalDate`
     * was authored by us (SENT label, @nilathra.com, or the connected mailbox).
     */
    private async hasOurReplyAfterMessage(threadId: string, inboundInternalDate: number): Promise<boolean> {
        try {
            if (!threadId) return false;
            const res = await this.gmail.users.threads.get({
                userId: 'me',
                id: threadId,
                format: 'metadata',
                metadataHeaders: ['From'],
            });
            const msgs = res.data.messages || [];
            for (const m of msgs) {
                const ts = Number(m.internalDate || 0);
                if (ts <= inboundInternalDate) continue;
                const labels = m.labelIds || [];
                if (labels.includes('DRAFT') || labels.includes('TRASH') || labels.includes('SPAM')) continue;

                const fromHeader = (m.payload?.headers?.find((h) => h.name?.toLowerCase() === 'from')?.value || '').toLowerCase();
                const isFromUs =
                    labels.includes('SENT') ||
                    fromHeader.includes('@nilathra.com') ||
                    fromHeader.includes('champikanirosh@gmail.com');

                if (isFromUs) {
                    return true;
                }
            }
            return false;
        } catch (err) {
            console.warn(`Could not check thread reply status for ${threadId}:`, err);
            return false;
        }
    }

    /**
     * Fetch all messages in a Gmail thread in chronological order so the SPOC agent
     * has complete conversation context.
     */
    async getThreadMessages(threadId: string): Promise<GmailMessage[]> {
        try {
            if (!process.env.GOOGLE_REFRESH_TOKEN || !threadId) return [];
            const res = await this.gmail.users.threads.get({
                userId: 'me',
                id: threadId,
                format: 'full',
            });
            const msgs = res.data.messages || [];
            return msgs
                .map((data) => {
                    const headers = data.payload?.headers || [];
                    const subject = headers.find(h => h.name?.toLowerCase() === 'subject')?.value || '(No Subject)';
                    const from = headers.find(h => h.name?.toLowerCase() === 'from')?.value || 'Unknown Sender';
                    const to = headers.find(h => h.name?.toLowerCase() === 'to')?.value || '';
                    const cc = headers.find(h => h.name?.toLowerCase() === 'cc')?.value || '';
                    const date = headers.find(h => h.name?.toLowerCase() === 'date')?.value || '';
                    const messageIdHeader = headers.find(h => h.name?.toLowerCase() === 'message-id')?.value || '';
                    const referencesHeader = headers.find(h => h.name?.toLowerCase() === 'references')?.value || '';

                    let bodyHtml = '';
                    let bodyText = '';
                    const extractBody = (part: any) => {
                        if (part.mimeType === 'text/plain' && part.body?.data) {
                            bodyText += Buffer.from(part.body.data, 'base64').toString('utf-8');
                        } else if (part.mimeType === 'text/html' && part.body?.data) {
                            bodyHtml += Buffer.from(part.body.data, 'base64').toString('utf-8');
                        } else if (part.parts) {
                            part.parts.forEach(extractBody);
                        }
                    };
                    if (data.payload) extractBody(data.payload);

                    return {
                        id: data.id!,
                        threadId: data.threadId!,
                        snippet: data.snippet || '',
                        internalDate: data.internalDate || '0',
                        subject,
                        from,
                        to,
                        cc,
                        date,
                        isUnread: data.labelIds?.includes('UNREAD') || false,
                        bodyHtml,
                        bodyText,
                        messageIdHeader,
                        referencesHeader,
                    } as GmailMessage;
                })
                .sort((a, b) => Number(a.internalDate) - Number(b.internalDate));
        } catch (error) {
            console.error(`Error fetching thread ${threadId}:`, error);
            return [];
        }
    }

    /**
     * Send a threaded reply via Gmail API using a verified "Send Mail As" @nilathra.com alias.
     */
    async sendThreadedReply(params: {
        threadId: string;
        to: string;
        cc?: string;
        fromAlias?: string;
        subject: string;
        originalMessageId?: string;
        referencesHeader?: string;
        replyHtml: string;
    }): Promise<{ success: boolean; sentMessageId?: string; error?: string }> {
        try {
            if (!process.env.GOOGLE_REFRESH_TOKEN) {
                return { success: false, error: 'Gmail API is not configured (GOOGLE_REFRESH_TOKEN missing).' };
            }

            const replySubject = params.subject.toLowerCase().startsWith('re:')
                ? params.subject
                : `Re: ${params.subject}`;
            const utf8Subject = `=?utf-8?B?${Buffer.from(replySubject).toString('base64')}?=`;

            const messageParts: string[] = [];
            if (params.fromAlias && params.fromAlias.trim()) {
                messageParts.push(`From: ${params.fromAlias.trim()}`);
            }
            messageParts.push(`To: ${params.to.trim()}`);
            if (params.cc && params.cc.trim()) {
                messageParts.push(`Cc: ${params.cc.trim()}`);
            }
            messageParts.push(`Subject: ${utf8Subject}`);
            messageParts.push('Content-Type: text/html; charset=utf-8');
            messageParts.push('MIME-Version: 1.0');

            if (params.originalMessageId) {
                messageParts.push(`In-Reply-To: ${params.originalMessageId}`);
                const refs = [params.referencesHeader, params.originalMessageId]
                    .filter(Boolean)
                    .join(' ')
                    .trim();
                messageParts.push(`References: ${refs}`);
            }

            messageParts.push('', params.replyHtml);
            const rawMessage = messageParts.join('\r\n');

            const encodedMessage = Buffer.from(rawMessage)
                .toString('base64')
                .replace(/\+/g, '-')
                .replace(/\//g, '_')
                .replace(/=+$/, '');

            const sent = await this.gmail.users.messages.send({
                userId: 'me',
                requestBody: {
                    raw: encodedMessage,
                    threadId: params.threadId || undefined,
                },
            });

            return { success: true, sentMessageId: sent.data.id || undefined };
        } catch (error: any) {
            console.error('Error in sendThreadedReply:', error);
            return { success: false, error: error?.message || 'Failed to send reply via Gmail.' };
        }
    }
}

// Export singleton instance
export const gmailService = new GmailService();
