import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
export const projectRoot=fileURLToPath(new URL('../',import.meta.url));
export const workspaceRoot=projectRoot;
export const upstreamRoot=resolve(projectRoot,'vendor/stack-chan');
export const upstreamWeb=resolve(upstreamRoot,'web');
