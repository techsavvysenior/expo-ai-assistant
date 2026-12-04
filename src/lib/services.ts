import { isDemo } from './config';
import { demoRepository } from './data/demoStore';
import { supabaseRepository } from './data/supabaseRepository';
import type { ChatRepository } from './data/types';
import { demoTransport } from './transport/demoTransport';
import { supabaseTransport } from './transport/supabaseTransport';
import type { ChatTransport } from './transport/types';

/** Single switch between demo mode and the real backend. Screens only see these interfaces. */
export const transport: ChatTransport = isDemo ? demoTransport : supabaseTransport;
export const repository: ChatRepository = isDemo ? demoRepository : supabaseRepository;
