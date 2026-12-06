import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/site-web/auth';
import {
  getCmsPage,
  getPageHistoryVersion,
  listPageHistory,
  recordPageHistorySnapshot,
  saveCmsPage,
} from '@/lib/site-web/pages-store';
import type { CmsPageData } from '@/lib/site-web/cms-types';

export const dynamic = 'force-dynamic';

interface RouteContext {
  params: Promise<{ pageId: string }>;
}

export async function GET(request: NextRequest, context: RouteContext) {
  const auth = await requireAdmin(request);
  if (auth instanceof NextResponse) return auth;
  try {
    const { pageId } = await context.params;
    const versions = await listPageHistory(pageId, 10);
    return NextResponse.json(
      { success: true, versions },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: unknown) {
    return NextResponse.json({ success: false, error: (err as Error).message }, { status: 500 });
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  const auth = await requireAdmin(request);
  if (auth instanceof NextResponse) return auth;
  try {
    const { pageId } = await context.params;
    const body = (await request.json()) as {
      versionId?: string;
      scope?: 'page' | 'section' | 'element';
      sectionKey?: string;
      elementKey?: string;
    };
    if (!body?.versionId) {
      return NextResponse.json({ success: false, message: 'versionId requis.' }, { status: 400 });
    }

    const version = await getPageHistoryVersion(pageId, body.versionId);
    if (!version) {
      return NextResponse.json({ success: false, message: 'Version introuvable.' }, { status: 404 });
    }

    const current = await getCmsPage(pageId);
    if (current) {
      const existingList = await listPageHistory(pageId, 10);
      if (existingList.length < 10) {
        await recordPageHistorySnapshot(pageId, current, {
          author: 'Administrateur',
          type: 'manual',
          summary: ['État avant restauration'],
        });
      }
    }

    const scope = body.scope || 'page';
    const now = new Date().toISOString();
    let restored: CmsPageData;

    if (scope === 'page') {
      restored = {
        ...version.pageData,
        id: pageId,
        updatedAt: now,
      };
    } else if (scope === 'section') {
      if (!body.sectionKey) {
        return NextResponse.json({ success: false, message: 'sectionKey requis.' }, { status: 400 });
      }
      const base: CmsPageData = current ?? {
        id: pageId,
        name: version.pageData.name ?? pageId,
        slug: version.pageData.slug ?? `/${pageId}`,
        updatedAt: now,
        sections: {},
      };
      const nextSections = { ...(base.sections || {}) };
      const targetSection = version.pageData.sections?.[body.sectionKey];
      if (targetSection !== undefined) {
        nextSections[body.sectionKey] = targetSection;
      } else {
        delete nextSections[body.sectionKey];
      }
      restored = { ...base, sections: nextSections, updatedAt: now };
    } else if (scope === 'element') {
      if (!body.sectionKey || !body.elementKey) {
        return NextResponse.json(
          { success: false, message: 'sectionKey et elementKey requis.' },
          { status: 400 }
        );
      }
      const base: CmsPageData = current ?? {
        id: pageId,
        name: version.pageData.name ?? pageId,
        slug: version.pageData.slug ?? `/${pageId}`,
        updatedAt: now,
        sections: {},
      };
      const nextSections = { ...(base.sections || {}) };
      const curSection = { ...((nextSections[body.sectionKey] as Record<string, unknown>) || {}) };
      const curElements = { ...((curSection._elements as Record<string, unknown>) || {}) };

      const verSection = (version.pageData.sections?.[body.sectionKey] as Record<string, unknown>) || {};
      const verElements = (verSection._elements as Record<string, unknown>) || {};

      if (body.elementKey in verElements && verElements[body.elementKey] !== undefined) {
        curElements[body.elementKey] = verElements[body.elementKey];
      } else {
        delete curElements[body.elementKey];
      }
      curSection._elements = curElements;
      nextSections[body.sectionKey] = curSection;
      restored = { ...base, sections: nextSections, updatedAt: now };
    } else {
      return NextResponse.json({ success: false, message: 'Scope invalide.' }, { status: 400 });
    }

    await saveCmsPage(pageId, restored);
    return NextResponse.json(
      { success: true, page: restored },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err: unknown) {
    return NextResponse.json({ success: false, error: (err as Error).message }, { status: 500 });
  }
}
