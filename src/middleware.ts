import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function middleware(request: NextRequest) {
    const { pathname } = request.nextUrl;

    // --- FAVICON FALLBACK LOGIC ---
    if (pathname.startsWith('/favicon.ico')) {
        const url = request.nextUrl.clone();
        url.pathname = '/icon.png';
        return NextResponse.rewrite(url);
    }

    // --- I18N LOGIC for Non-Admin Routes ---
    const excludedPaths = ['/admin', '/admin-new', '/api', '/_next'];
    const isI18nPath = !excludedPaths.some(path => pathname.startsWith(path)) && !pathname.includes('.');

    // Clone request headers early so we can pass them in NextResponse.next()
    const requestHeaders = new Headers(request.headers);

    const segments = pathname.split('/').filter(Boolean);
    let targetPathname = pathname;
    let pathLocale: 'de' | 'fr' | null = null;

    // 301 redirect redundant /en/... URLs to canonical root /... URLs
    if (isI18nPath && segments.length > 0 && segments[0] === 'en') {
        const cleanUrl = request.nextUrl.clone();
        cleanUrl.pathname = '/' + segments.slice(1).join('/');
        return NextResponse.redirect(cleanUrl, 301);
    }

    if (segments.length > 0 && (segments[0] === 'de' || segments[0] === 'fr')) {
        pathLocale = segments[0];
        targetPathname = '/' + segments.slice(1).join('/');
        if (targetPathname === '') targetPathname = '/';
    }

    // Strict URL-based locale (Google International SEO best practice):
    // /de/... -> 'de', /fr/... -> 'fr', all unprefixed URLs -> 'en' (never serve DE/FR HTML on English URLs)
    const locale = pathLocale || 'en';
    if (isI18nPath) {
        requestHeaders.set('x-locale', locale);
    }

    let supabaseResponse: NextResponse;

    if (pathLocale && targetPathname !== pathname) {
        const url = request.nextUrl.clone();
        url.pathname = targetPathname;
        supabaseResponse = NextResponse.rewrite(url, {
            request: {
                headers: requestHeaders,
            }
        });
    } else {
        supabaseResponse = NextResponse.next({
            request: {
                headers: requestHeaders,
            }
        });
    }

    // --- AUTH LOGIC for Admin Routes ---
    if (pathname.startsWith('/admin')) {
        // Skip initializing Supabase if env variables are not present yet
        if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
            console.warn('Supabase environment variables are missing. Middleware is skipping authentication checks.');
            return supabaseResponse;
        }

        const supabase = createServerClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL,
            process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
            {
                cookies: {
                    getAll() {
                        return request.cookies.getAll()
                    },
                    setAll(cookiesToSet) {
                        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
                        supabaseResponse = NextResponse.next({
                            request: {
                                headers: requestHeaders, // keep the cloned headers
                            }
                        })
                        cookiesToSet.forEach(({ name, value, options }) =>
                            supabaseResponse.cookies.set(name, value, options)
                        )
                    },
                },
            }
        )

        const {
            data: { user },
        } = await supabase.auth.getUser()

        if (pathname !== '/admin/login') {
            if (!user) {
                const url = request.nextUrl.clone()
                url.pathname = '/admin/login'
                return NextResponse.redirect(url)
            }
        }

        if (pathname === '/admin/login' && user) {
            const url = request.nextUrl.clone()
            url.pathname = '/admin'
            return NextResponse.redirect(url)
        }
    }

    return supabaseResponse
}

export const config = {
    matcher: [
        '/((?!api|_next/static|_next/image|images|favicon.ico).*)',
    ],
};
