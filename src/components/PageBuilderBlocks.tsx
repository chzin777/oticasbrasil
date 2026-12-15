import type { ComponentProps } from 'react';
import dynamic from 'next/dynamic';
import { hasFreeBlocks } from '../lib/pageLayout';
import type { PageBuilderRender as Render } from '../lib/pageBuilder';

const PageBuilderRender = dynamic(() => import('../lib/pageBuilder').then((m) => m.PageBuilderRender), { ssr: false });

/* Blocos criados no editor de páginas: o código do editor só é baixado quando a página tem algum */
export const PageBuilderBlocks = (props: ComponentProps<typeof Render>) => (
  hasFreeBlocks(props.data) ? <PageBuilderRender {...props} /> : null
);
