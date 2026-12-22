// 所有功能模組在這裡註冊（順序＝側欄順序）
import type { AdminModule } from './types';
import { siteContent } from './site-content';
import { deployments } from './deployments';
import { system } from './system';

export const MODULES: AdminModule[] = [siteContent, deployments, system];
