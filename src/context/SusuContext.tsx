import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  AgentAccount,
  AgentKycData,
  AgentPaymentConfig,
  AppNotification,
  DailyPayment,
  FeedPost,
  GroupMember,
  GroupScheduleSettings,
  LiveSupportConfig,
  MemberSlot,
  MemberSlotDraft,
  PaymentMethod,
  PayoutScheduleWeek,
  SuperAdminPaymentConfig,
  SusuGroup,
  User,
  UserRole
} from '../types/susu';

import { formatDateStr, getNearestMonday } from '../utils/dates';
import { generateSlotPayoutSchedule, getSlotDailyAmount, reorderRotationQueue, shuffleFutureRotation } from '../utils/rotation';
import { generatePaystackReference } from '../utils/paystack';
import { DatabaseService, mapAgentAccount, supabase } from '../services/db';
import { getUpcomingDailyDates, isContributionPaymentDate } from '../utils/cycles';

// --- FIX 1: Define AgentMessage here ---
export interface AgentMessage {
  id: string;
  agentId: string;
  groupId: string;
  memberId: string; // 'all' or member.id
  senderRole: 'agent';
  message: string;
  createdAt: string;
  read: boolean;
}

export interface PlatformSettings {
  agentActivationFee: number;
  currency: string;
  treasuryAccount: string;
}

export interface SusuContextType {
  isAgentAuthReady: boolean;
  currentUserRole: UserRole;
  activeMemberId: string;
  activeUser: User;
  group: SusuGroup | null;
  groups: SusuGroup[];
  myGroups: SusuGroup[];
  myMembers: GroupMember[];
  myPayments: DailyPayment[];
  activeGroupId: string;
  setActiveGroupId: (groupId: string) => void;
  members: GroupMember[];
  memberSlots: MemberSlot[];
  schedule: PayoutScheduleWeek[];
  payments: DailyPayment[];
  posts: FeedPost[];
  agentAccount: AgentAccount;
  agents: AgentAccount[];
  activeAgentId: string;
  setActiveAgentId: (agentId: string) => void;
  createAgent: (data: Partial<AgentAccount>, password: string) => Promise<{ requiresEmailConfirmation: boolean }>;
  signOut: () => Promise<void>;
  refreshAgentAccount: (agentId?: string) => Promise<AgentAccount>;
  refreshAgents: () => Promise<void>;
  agentPaymentConfig: AgentPaymentConfig;
  platformPaymentConfig: SuperAdminPaymentConfig;
  platformSettings: PlatformSettings;
  setRole: (role: UserRole, memberId?: string) => void;
  createGroup: (name: string, fixedDailyAmount: number, cycleStartDate?: string, currency?: string, agentId?: string, scheduleSettings?: Partial<GroupScheduleSettings>) => SusuGroup;
  updateGroupSettings: (settings: Partial<SusuGroup>, groupId?: string) => void;
  updateAgentPaymentConfig: (config: Partial<AgentPaymentConfig>) => void;
  updateAgentPaymentConfigForAgent: (agentId: string, config: Partial<AgentPaymentConfig>) => void;
  updatePlatformPaymentConfig: (config: Partial<SuperAdminPaymentConfig>) => Promise<void>;
  updatePlatformSettings: (settings: Partial<PlatformSettings>) => void;
  registerAgentKyc: (kycData: AgentKycData) => Promise<void>;
  activateAgentAccount: (paymentMethod: string, txRef: string) => Promise<void>;
  approveAgentKyc: (agentId: string, notes?: string) => Promise<void>;
  rejectAgentKyc: (agentId: string, reason: string) => Promise<void>;
  updateAgentAccount: (agentIdOrPartial: string | Partial<AgentAccount>, partial?: Partial<AgentAccount>) => void;
  updateAgentKyc: (agentIdOrKyc: string | Partial<AgentKycData>, kycData?: Partial<AgentKycData>) => void;
  deleteAgent: (agentIdOrOptions?: string | { resetGroup?: boolean }, options?: { resetGroup?: boolean }) => void;
  updateMemberProfile: (memberId: string, partial: Partial<GroupMember>) => void;
  loginWithUniqueCode: (code: string) => boolean;
  inviteMember: (name: string, email: string, phone: string, slots: MemberSlotDraft[], groupId?: string) => Promise<{ token: string; inviteUrl: string; uniqueCode: string }>;
  acceptInviteToken: (token: string, name: string, phone: string, slotPayoutCycles: { slotId: string; payoutCycleNumber: number }[]) => Promise<boolean>;
  removeMember: (memberId: string) => void;
  deleteGroup: (groupId?: string) => void;
  markCashPayment: (memberId: string, dateStr: string, slotIds: string[]) => Promise<void>;
  markSlotPaidOut: (slotId: string) => Promise<void>;
  remindMember: (memberId: string) => Promise<void>;
  refreshMemberPayments: (memberId: string) => Promise<void>;
  processPayment: (memberId: string, dates: string[], method: PaymentMethod, paystackRef?: string, platformFee?: number) => Promise<void>;
  reorderCalendar: (fromIndex: number, toIndex: number) => void;
  shuffleCalendar: () => void;
  addFeedPost: (title: string, body: string, visibility: 'public' | 'group') => void;
  resetDemoData: () => void;
  resetSystemData: () => void;
  getMemberReliability: (memberId: string) => number;
  selectRotationSlot: (memberId: string, targetCycleNumber: number, roleOverride?: UserRole) => { success: boolean; message: string };
  liveSupportConfig: LiveSupportConfig;
  updateLiveSupportConfig: (config: Partial<LiveSupportConfig>) => void;
  notifications: AppNotification[];
  markNotificationAsRead: (id: string) => void;
  markAllNotificationsAsRead: () => void;
  addNotification: (notification: Omit<AppNotification, 'id' | 'read' | 'createdAt'>) => void;
  clearAllNotifications: () => void;
  broadcastAgentNotification: (recipient: string, title: string, message: string) => Promise<void>;
  // FIX 2: Add messaging to type
  agentMessages: AgentMessage[];
  sendAgentMessage: (groupId: string, memberId: string, message: string) => Promise<void>;
}

const INITIAL_SUPER_ADMIN_USER: User = {
  id: 'usr-super-admin',
  name: 'Super Administrator',
  email: import.meta.env.VITE_SUPER_ADMIN_EMAIL || 'admin@susu.platform',
  phone: '',
  role: 'super_admin',
  avatarUrl: ''
};

const INITIAL_AGENT_USER: User = {
  id: 'usr-agent-1',
  name: 'Agent Organizer',
  email: '',
  phone: '',
  role: 'agent',
  avatarUrl: ''
};

export const INITIAL_AGENT_PAYMENT_CONFIG: AgentPaymentConfig = {
  provider: 'paystack',
  paymentMode: 'live',
  gatewayStatus: 'active',
  storeCheckoutType: 'Direct online payments',
  publicKey: import.meta.env.VITE_PAYSTACK_PUBLIC_KEY || '',
  enableDirectStoreProcessing: true,
  minResellerTopUp: 10.0,
  payoutMethod: 'momo',
  momoProvider: 'MTN',
  momoNumber: '',
  momoAccountName: '',
  bankName: '',
  bankAccountNumber: '',
  bankAccountName: '',
  bankBranch: '',
  allowPaystackOnline: true,
  allowCashOverride: true,
  allowBankTransfer: true,
  agentCommissionPercent: 1.5,
  dailyCutoffTime: '22:00',
  gracePeriodHours: 24,
  autoSendSmsReceipts: true,
  requireCashReceiptProof: false,
  paystackSubaccountCode: '',
  customReferencePrefix: 'SUSU-'
};

export const INITIAL_PLATFORM_PAYMENT_CONFIG: SuperAdminPaymentConfig = {
  provider: 'paystack',
  paymentMode: 'live',
  gatewayStatus: 'active',
  storeCheckoutType: 'Direct online payments',
  publicKey: import.meta.env.VITE_PAYSTACK_PUBLIC_KEY || '',
  enableDirectStoreProcessing: true,
  minResellerTopUp: 10.0,
  activeGateway: 'paystack',
  environment: 'live',
  masterPublicKey: import.meta.env.VITE_PAYSTACK_PUBLIC_KEY || '',
  webhookUrl: '',
  enableMultiGatewayFallback: false,
  fallbackGateway: 'none',
  globalPlatformFeePercent: 2.0,
  minTransactionFee: 0.50,
  agentActivationFee: 150,
  platformTreasuryAccount: '',
  settlementMode: 'automatic_cron',
  payoutDisbursementMethod: 'paystack_transfers',
  emergencyPayoutFreeze: false,
  supportedCurrencies: ['GH₵', '₦', '$', '£'],
  baseCurrency: 'GH₵',
  maxDailyTransactionLimit: 10000,
  maxPoolKycThreshold: 50000,
  enforceHmacSignatures: true,
  webhookIpWhitelist: ''
};

export const INITIAL_PLATFORM_SETTINGS: PlatformSettings = {
  agentActivationFee: 150,
  currency: 'GH₵',
  treasuryAccount: ''
};

export const EMPTY_AGENT_ACCOUNT: AgentAccount = {
  id: '',
  firstName: '',
  surname: '',
  email: '',
  phone: '',
  isOtpVerified: false,
  isKycSubmitted: false,
  isActivated: false,
  activationFeeAmount: 150,
  adminApprovalStatus: 'rejected',
  licenseNumber: '',
  kycData: undefined
};

export const INITIAL_AGENTS: AgentAccount[] = [];
export const INITIAL_AGENT_ACCOUNT: AgentAccount = EMPTY_AGENT_ACCOUNT;

export const INITIAL_LIVE_SUPPORT_CONFIG: LiveSupportConfig = {
  provider: 'rezolv',
  enabled: true,
  apiKey: import.meta.env.VITE_REZOLV_API_KEY || '',
  welcomeMessage: 'Hello! How can we help you with your Susu account today?',
  autoReply: true
};

export const INITIAL_NOTIFICATIONS: AppNotification[] = [];
const INITIAL_POSTS: FeedPost[] = [];

const SusuContext = createContext<SusuContextType | undefined>(undefined);

export const SusuProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isAgentAuthReady, setAgentAuthReady] = useState(!supabase);
  const [currentUserRole, setCurrentUserRole] = useState<UserRole>(() => {
    return 'visitor';
  });
  const [activeMemberId, setActiveMemberIdState] = useState<string>('');

  const setActiveMemberId = (id: string) => {
    setActiveMemberIdState(id);
  };

  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>(() => {
    return INITIAL_PLATFORM_SETTINGS;
  });

  const updatePlatformSettings = (settings: Partial<PlatformSettings>) => {
    setPlatformSettings(prev => {
      const next = {...prev,...settings };
      return next;
    });
    setPlatformPaymentConfig(prev => ({...prev, agentActivationFee: settings.agentActivationFee?? prev.agentActivationFee }));
  };









































// --- NOTIFICATIONS - SUPABASE ONLY (SINGLE SOURCE) ---
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [currentAgentId, setCurrentAgentIdState] = useState<string>('');
  const [activeAgentId, setActiveAgentIdState] = useState<string>('');

  useEffect(() => {
    const fetchNotifs = async () => {
      const role = currentUserRole as string;
      if (role === 'visitor' || !role) { setNotifications([]); return; }
      if (currentUserRole === 'member' && !activeMemberId) return;
      try {
        const { supabase } = await import('../services/db');
        if (!supabase) return;
        let query = supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(100);
        if (currentUserRole === 'member' && activeMemberId) query = query.eq('member_id', activeMemberId);
        if (currentUserRole === 'agent' && activeAgentId) query = query.or(`agent_id.eq.${activeAgentId},agent_id.is.null`);
        const { data, error } = await query;
        if (error) { console.error(error); return; }
        if (data) {
          setNotifications(data.map((d: any) => ({
            id: d.id, memberId: d.member_id, member_id: d.member_id, agentId: d.agent_id, agent_id: d.agent_id, groupId: d.group_id, group_id: d.group_id,
            title: d.title, description: d.description, message: d.message, type: d.type, read: d.read,
            time: new Date(d.created_at).toLocaleString(), createdAt: new Date(d.created_at).getTime(),
          })) as any);
        }
      } catch (e) { console.warn(e); }
    };
    fetchNotifs();
  }, [currentUserRole, activeMemberId, activeAgentId]);

  useEffect(() => {
    const role = currentUserRole as string;
    if (role === 'visitor' || !role) { setNotifications([]); return; }
    if (currentUserRole === 'member' && !activeMemberId) return;
    let channel: any;
    (async () => {
      const { supabase } = await import('../services/db');
      if (!supabase) return;
      const chName = `notifs-${currentUserRole}-${activeMemberId || activeAgentId || 'all'}-${Date.now()}`;
      channel = supabase.channel(chName).on('postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: currentUserRole === 'member' && activeMemberId ? `member_id=eq.${activeMemberId}` : undefined } as any,
        (payload: any) => {
          const d = payload.new;
          if (currentUserRole === 'agent' && d.agent_id && d.agent_id !== activeAgentId) return;
          const nn = { id: d.id, memberId: d.member_id, member_id: d.member_id, agentId: d.agent_id, agent_id: d.agent_id, groupId: d.group_id, group_id: d.group_id, title: d.title, description: d.description, message: d.message, type: d.type, read: d.read ?? false, time: new Date(d.created_at).toLocaleString(), createdAt: Date.now() } as any;
          setNotifications((prev) => prev.find((p) => p.id === d.id) ? prev : [nn, ...prev]);
        }).subscribe();
    })();
    return () => { if (channel) import('../services/db').then(m => m.supabase?.removeChannel(channel)); };
  }, [currentUserRole, activeMemberId, activeAgentId]);

  const markNotificationAsRead = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    try { const { supabase } = await import('../services/db'); if (supabase) await supabase.from('notifications').update({ read: true }).eq('id', id); } catch {}
  };
  const markAllNotificationsAsRead = async () => {
    setNotifications((prev) => prev.map((n) =>
      currentUserRole !== 'agent' || n.agentId === activeAgentId ? { ...n, read: true } : n
    ));
    try {
      const { supabase } = await import('../services/db');
      if (!supabase) return;
      if (currentUserRole === 'member' && activeMemberId) await supabase.from('notifications').update({ read: true }).eq('member_id', activeMemberId);
      if (currentUserRole === 'agent' && activeAgentId) await supabase.from('notifications').update({ read: true }).eq('agent_id', activeAgentId);
    } catch {}
  };
  const addNotification = async (notification: Omit<AppNotification, 'id' | 'read' | 'createdAt'>) => {
    try {
      const { supabase } = await import('../services/db');
      if (!supabase) return;
      await supabase.from('notifications').insert({
        member_id: (notification as any).memberId || (notification as any).member_id || null,
        group_id: (notification as any).groupId || (notification as any).group_id || null,
        title: notification.title, description: (notification as any).description,
        message: (notification as any).message || (notification as any).description,
        type: (notification as any).type || 'info', read: false,
      });
    } catch (e) { console.error(e); }
  };
  const broadcastAgentNotification = async (recipient: string, title: string, message: string) => {
    if (currentUserRole !== 'super_admin') throw new Error('Only a Super Admin can send agent announcements.');
    const trimmedTitle = title.trim();
    const trimmedMessage = message.trim();
    if (!trimmedTitle || !trimmedMessage) throw new Error('Enter both a title and a message.');
    const recipients = recipient === 'all'
      ? agents
      : agents.filter((agent) => agent.id === recipient);
    if (!recipients.length) throw new Error('No matching agent accounts were found.');
    if (!supabase) throw new Error('Notifications cannot be sent because Supabase is not configured.');

    const createdAt = new Date().toISOString();
    const rows = recipients.map((agent) => ({
      id: `agent-note-${crypto.randomUUID()}`,
      agent_id: agent.id,
      member_id: null,
      group_id: null,
      title: trimmedTitle,
      description: trimmedMessage,
      message: trimmedMessage,
      time: createdAt,
      type: 'info',
      read: false,
      created_at: createdAt
    }));
    const { error } = await supabase.from('notifications').insert(rows);
    if (error) throw new Error(`Could not send agent announcement: ${error.message}`);
  };
  const clearAllNotifications = async () => {
    try {
      const { supabase } = await import('../services/db');
      if (supabase && currentUserRole === 'member' && activeMemberId) await supabase.from('notifications').delete().eq('member_id', activeMemberId);
      setNotifications([]);
    } catch {}
  };
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  const [liveSupportConfig, setLiveSupportConfig] = useState<LiveSupportConfig>(() => {
    return INITIAL_LIVE_SUPPORT_CONFIG;
  });
  const updateLiveSupportConfig = (config: Partial<LiveSupportConfig>) => setLiveSupportConfig(prev => ({...prev,...config }));

  // --- Messaging State ---
  const [agentMessages, setAgentMessages] = useState<AgentMessage[]>([]);
  const [agentRegistry, setAgentRegistry] = useState<Record<string, AgentAccount>>({});
  const [agents, setAgents] = useState<AgentAccount[]>([]);
 

  useEffect(() => {
    if (!supabase) {
      setAgentAuthReady(true);
      return;
    }

    let mounted = true;
    const restoreAgent = async (user: { id: string; email?: string }) => {
      try {
        const adminEmail = (import.meta.env.VITE_SUPER_ADMIN_EMAIL || 'admin@susu.platform').trim().toLowerCase();
        if (user.email?.trim().toLowerCase() === adminEmail) {
          if (mounted) {
            setActiveAgentIdState('');
            setCurrentAgentIdState('');
            setCurrentUserRole('super_admin');
          }
          return;
        }

        let { data, error } = await supabase
          .from('agent_accounts')
          .select('*')
          .eq('user_id', user.id)
          .maybeSingle();
        if (error) throw error;

        if (!data && user.email) {
          const result = await supabase
            .from('agent_accounts')
            .select('*')
            .eq('email', user.email.toLowerCase())
            .maybeSingle();
          if (result.error) throw result.error;
          data = result.data;
          if (data && data.user_id !== user.id) {
            const { error: linkError } = await supabase
              .from('agent_accounts')
              .update({ user_id: user.id })
              .eq('id', data.id);
            if (linkError) throw linkError;
          }
        }

        if (!data) throw new Error('No agent profile is linked to the signed-in Supabase user.');
        const restoredAgent = mapAgentAccount(data);
        if (mounted) {
          setAgents(prev => [restoredAgent, ...prev.filter(agent => agent.id !== restoredAgent.id)]);
          setActiveAgentIdState(restoredAgent.id);
          setCurrentAgentIdState(restoredAgent.id);
          setCurrentUserRole('agent');
        }
        if (
          (!data.is_kyc_submitted && restoredAgent.isKycSubmitted) ||
          (!data.is_activated && restoredAgent.isActivated)
        ) {
          await DatabaseService.saveAgentAccount(restoredAgent, user.id);
        }
      } catch (error) {
        console.error('Unable to restore the signed-in agent:', error);
      } finally {
        if (mounted) setAgentAuthReady(true);
      }
    };

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if ((event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || event === 'PASSWORD_RECOVERY') && session?.user) {
        window.setTimeout(() => {
          if (mounted) void restoreAgent(session.user);
        }, 0);
      } else if (event === 'SIGNED_OUT' && mounted) {
        setCurrentUserRole('visitor');
        setActiveAgentIdState('');
        setCurrentAgentIdState('');
        setAgentAuthReady(true);
      } else if (event === 'INITIAL_SESSION' && mounted) {
        setAgentAuthReady(true);
      }
    });

    return () => {
      mounted = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  const setActiveAgentId = (agentId: string) => {
    setActiveAgentIdState(agentId);
    const agent = agents.find(a => a.id === agentId);
    if (agent?.email) {
      setCurrentAgentIdState(agentId);
    }
    const agentGroups = groups.filter(g => g.agentId === agentId);
    if (agentGroups.length > 0) {
      const isCurrentValid = agentGroups.some(g => g.id === activeGroupId);
      if (!isCurrentValid) {
        setActiveGroupIdState(agentGroups[0].id);
      }
    } else {
      setActiveGroupIdState('');
    }
  };

  const refreshAgentAccount = React.useCallback(async (agentId = activeAgentId): Promise<AgentAccount> => {
    if (!agentId) throw new Error('No active agent account is selected.');
    const refreshedAgent = await DatabaseService.getAgentAccount(agentId);
    setAgents(prev => [refreshedAgent, ...prev.filter(agent => agent.id !== refreshedAgent.id)]);
    if (refreshedAgent.isKycSubmitted) await DatabaseService.saveAgentAccount(refreshedAgent);
    return refreshedAgent;
  }, [activeAgentId]);

  const refreshAgents = React.useCallback(async (): Promise<void> => {
    const refreshedAgents = await DatabaseService.loadAgents();
    setAgents(refreshedAgents);
  }, []);

  const agentAccount: AgentAccount = (() => {
    if (activeAgentId) {
      const fromArray = agents.find(a => a.id === activeAgentId);
      if (fromArray) return fromArray;
    }
    if (currentAgentId) {
      const current = agents.find(a => a.id === currentAgentId);
      if (current) return current;
    }
    return agents[0] || EMPTY_AGENT_ACCOUNT;
  })();

  useEffect(() => {
    const updated: Record<string, AgentAccount> = {};
    agents.forEach(agent => {
      if (agent.email) updated[agent.email.toLowerCase()] = agent;
    });
    setAgentRegistry(updated);
  }, [agents]);

  const [groups, setGroups] = useState<SusuGroup[]>([]);
  const [activeGroupId, setActiveGroupIdState] = useState<string>('');

  const setActiveGroupId = (groupId: string) => {
    setActiveGroupIdState(groupId);
  };

  const [members, setMembers] = useState<GroupMember[]>([]);
  const [memberSlots, setMemberSlots] = useState<MemberSlot[]>([]);
  const [payments, setPayments] = useState<DailyPayment[]>([]);
  const [posts, setPosts] = useState<FeedPost[]>(INITIAL_POSTS);

   const FALLBACK_GROUP: SusuGroup = {
    id: 'fallback-platform-group',
    agentId: activeAgentId || '',
    name: 'Platform Default Group',
    fixedDailyAmount: 50,
    currency: 'GH₵',
    cycleStartDate: getNearestMonday(),
    startDate: getNearestMonday(),
    contributionFrequency: 'weekly',
    contributionIntervalDays: 7,
    contributionDays: [],
    payoutFrequency: 'weekly',
    payoutIntervalDays: 7,
    payoutDays: [],
    status: 'active',
    createdAt: formatDateStr(new Date()),
    paystackPublicKey: ''
  };

  const group: SusuGroup | null = (() => {
    if (groups.length === 0) return FALLBACK_GROUP;
    if (currentUserRole === 'agent') {
      const agentGroups = groups.filter(g => g.agentId === activeAgentId);
      if (agentGroups.length === 0) return FALLBACK_GROUP;
      const selected = agentGroups.find(g => g.id === activeGroupId);
      if (selected) return selected;
      return agentGroups[0];
    }
    if (currentUserRole === 'member') {
      const activeMember = members.find(m => m.id === activeMemberId) || members[0];
      if (activeMember?.groupId) {
        const memberGroup = groups.find(g => g.id === activeMember.groupId);
        if (memberGroup) return memberGroup;
      }
      const selected = groups.find(g => g.id === activeGroupId);
      return selected || groups[0] || FALLBACK_GROUP;
    }
    const selected = groups.find(g => g.id === activeGroupId);
    return selected || groups[0] || FALLBACK_GROUP;
  })();

  const myGroups = groups.filter(g => g.agentId === activeAgentId);
  const myGroupIds = new Set(myGroups.map(g => g.id));
  const myMembers = members.filter(m => m.groupId && myGroupIds.has(m.groupId));
  const myPayments = payments.filter(p => p.groupId && myGroupIds.has(p.groupId));

  const [agentPaymentConfigs, setAgentPaymentConfigs] = useState<Record<string, AgentPaymentConfig>>({});

  const agentPaymentConfig: AgentPaymentConfig = (() => {
    if (activeAgentId && agentPaymentConfigs[activeAgentId]) return agentPaymentConfigs[activeAgentId];
    if (currentUserRole === 'member' && group?.agentId && agentPaymentConfigs[group.agentId]) return agentPaymentConfigs[group.agentId];
    return INITIAL_AGENT_PAYMENT_CONFIG;
  })();

   const updateAgentPaymentConfig = (config: Partial<AgentPaymentConfig>) => {
    const aid = activeAgentId || 'default';
    setAgentPaymentConfigs(prev => {
      const current = prev[aid] || INITIAL_AGENT_PAYMENT_CONFIG;
      const updated = { ...prev, [aid]: { ...current, ...config } };
      return updated;
    });

    // ✅ FIX: Save directly to Supabase so phone sees it instantly
    (async () => {
      try {
        const { supabase } = await import('../services/db');
        if (!supabase || !aid || aid === 'default') return;
        // Don't save if aid is an email
        if (aid.includes('@')) return;
        const merged = { ...(agentPaymentConfigs[aid] || INITIAL_AGENT_PAYMENT_CONFIG), ...config };
        const { error } = await supabase.from('payment_configs').upsert({
          entity_type: `agent_${aid}`,
          config: {
            momoNumber: merged.momoNumber || '',
            momoName: (merged as any).momoName || merged.momoAccountName || '',
            momoAccountName: merged.momoAccountName || (merged as any).momoName || '',
            subaccountCode: (merged as any).subaccountCode || (merged as any).paystackSubaccountCode || '',
            payoutMethod: merged.payoutMethod || 'momo',
            momoProvider: merged.momoProvider || 'MTN',
            bankName: merged.bankName || '',
            bankAccountNumber: merged.bankAccountNumber || '',
            bankAccountName: merged.bankAccountName || '',
            allowPaystackOnline: merged.allowPaystackOnline ?? true,
            agentCommissionPercent: merged.agentCommissionPercent ?? 1.5,
            dailyCutoffTime: merged.dailyCutoffTime || '',
            provider: 'paystack',
            isConnected: true,
          }
        }, { onConflict: 'entity_type' });
        if (error) console.error('Save agent payout to Supabase failed:', error.message);
        else console.log('✅ Agent payout saved to Supabase:', aid);
      } catch (e) { console.warn(e); }
    })();
  };

  const updateAgentPaymentConfigForAgent = (agentId: string, config: Partial<AgentPaymentConfig>) => {
    setAgentPaymentConfigs(prev => {
      const current = prev[agentId] || INITIAL_AGENT_PAYMENT_CONFIG;
      const updated = { ...prev, [agentId]: { ...current, ...config } };
      return updated;
    });
    // ✅ Same direct cloud save for specific agent
    (async () => {
      try {
        const { supabase } = await import('../services/db');
        if (!supabase || !agentId || agentId.includes('@')) return;
        const merged = { ...(agentPaymentConfigs[agentId] || INITIAL_AGENT_PAYMENT_CONFIG), ...config };
        await supabase.from('payment_configs').upsert({
          entity_type: `agent_${agentId}`,
          config: {
            momoNumber: merged.momoNumber || '',
            momoName: (merged as any).momoName || merged.momoAccountName || '',
            momoAccountName: merged.momoAccountName || (merged as any).momoName || '',
            subaccountCode: (merged as any).subaccountCode || (merged as any).paystackSubaccountCode || '',
            payoutMethod: merged.payoutMethod || 'momo',
            momoProvider: merged.momoProvider || 'MTN',
            bankName: merged.bankName || '',
            bankAccountNumber: merged.bankAccountNumber || '',
            bankAccountName: merged.bankAccountName || '',
            allowPaystackOnline: merged.allowPaystackOnline ?? true,
            agentCommissionPercent: merged.agentCommissionPercent ?? 1.5,
            dailyCutoffTime: merged.dailyCutoffTime || '',
            provider: 'paystack',
            isConnected: true,
          }
        }, { onConflict: 'entity_type' });
      } catch (e) { console.warn(e); }
    })();
  };


  const [platformPaymentConfig, setPlatformPaymentConfig] = useState<SuperAdminPaymentConfig>(() => {
    return {...INITIAL_PLATFORM_PAYMENT_CONFIG, agentActivationFee: platformSettings.agentActivationFee };
  });

  const [schedule, setSchedule] = useState<PayoutScheduleWeek[]>([]);
  useEffect(() => {
    if (!group) { setSchedule([]); return; }
    const groupMembers = members.filter((member) => member.groupId === group.id);
    const groupSlots = memberSlots.filter((slot) => slot.groupId === group.id);
    setSchedule(generateSlotPayoutSchedule(group.id, group, groupSlots, groupMembers));
  }, [group, members, memberSlots]);

  const [isDbLoaded, setIsDbLoaded] = useState(false);

  // 1. Load main data from DB - FIXED NOT TO WIPE
  useEffect(() => {
    DatabaseService.loadState().then((dbState) => {
      setGroups(dbState.groups || (dbState.group ? [dbState.group] : []));
      setMembers(dbState.members || []);
      setMemberSlots(dbState.memberSlots || []);
      setPayments(dbState.payments || []);
      setPosts(dbState.posts || []);
      
      if (dbState.agents && dbState.agents.length > 0) {
        setAgents(prev => {
          const merged = new Map<string, AgentAccount>();
          prev.forEach(a => { if (a.id) merged.set(a.id, a); });
          dbState.agents.forEach((a: AgentAccount) => { 
            if (a.id && !merged.has(a.id)) merged.set(a.id, a); 
          });
          return Array.from(merged.values());
        });
      }
      
      if (dbState.agentPaymentConfigs && Object.keys(dbState.agentPaymentConfigs).length > 0) {
        setAgentPaymentConfigs(prev => ({...prev,...dbState.agentPaymentConfigs }));
      } else if (dbState.agentPaymentConfig) {
        setAgentPaymentConfigs(prev => ({...prev, default: dbState.agentPaymentConfig! }));
      }
      if (dbState.platformPaymentConfig) {
        setPlatformPaymentConfig(dbState.platformPaymentConfig);
        if (dbState.platformPaymentConfig.agentActivationFee) {
          setPlatformSettings(prev => ({...prev, agentActivationFee: dbState.platformPaymentConfig.agentActivationFee }));
        }
      }
      if (dbState.liveSupportConfig) setLiveSupportConfig(dbState.liveSupportConfig);
      if (dbState.agentMessages) setAgentMessages(dbState.agentMessages);
      setIsDbLoaded(true);
    }).catch((error) => {
      console.error('Failed to load Susu data:', error);
      alert(error instanceof Error ? error.message : 'Failed to load Susu data from Supabase.');
      setIsDbLoaded(true);
    });
  }, []);

const hasSkippedFirstSave = React.useRef(false);
  useEffect(() => {
    if (!isDbLoaded) return;
      // Skip the first save right after loading - data is already in DB
  if (!hasSkippedFirstSave.current) {
    hasSkippedFirstSave.current = true;
    return;
  }

    const timeout = setTimeout(() => {
const stateToSave = {
  group, groups, activeGroupId, members, payments, posts,
  agentAccount, agents, agentPaymentConfig, agentPaymentConfigs,
  platformPaymentConfig, liveSupportConfig, agentMessages
  // notifications removed - Supabase is source of truth
};
      DatabaseService.persistState(stateToSave as any).catch(err => console.warn('DB sync:', err));
    }, 1000);
    return () => clearTimeout(timeout);
   }, [isDbLoaded, groups, members, payments, agents, platformPaymentConfig, agentPaymentConfigs, agentPaymentConfig]);

  const getActiveUser = (): User => {
    if (currentUserRole === 'super_admin') {
      return {
      ...INITIAL_SUPER_ADMIN_USER,
        name: 'Super Administrator',
        email: import.meta.env.VITE_SUPER_ADMIN_EMAIL || 'admin@susu.platform',
        role: 'super_admin',
        id: 'usr-super-admin'
      };
    }
    if (currentUserRole === 'agent') {
      const agentName = agentAccount.kycData?.fullName || [agentAccount.firstName, agentAccount.surname].filter(Boolean).join(' ').trim();
      return {
        id: agentAccount.id,
        name: agentName || 'Agent Organizer',
        email: agentAccount.email || INITIAL_AGENT_USER.email,
        phone: agentAccount.phone || INITIAL_AGENT_USER.phone,
        role: 'agent',
        avatarUrl: agentAccount.avatarUrl || agentAccount.kycData?.selfieUrl || (agentAccount.email? `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(agentAccount.email)}` : INITIAL_AGENT_USER.avatarUrl)
      };
    }
    if (currentUserRole === 'visitor') {
      return { id: 'usr-visitor', name: 'Guest Visitor', email: 'guest@example.com', phone: '', role: 'visitor' };
    }
    const mem = members.find((m) => m.id === activeMemberId) || members[0];
    if (!mem) return { id: 'usr-member-guest', name: 'Member', email: '', phone: '', role: 'member' };
    return { id: mem.userId, name: mem.name, email: mem.email, phone: mem.phone, role: 'member', avatarUrl: mem.avatarUrl || `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(mem.name)}` };
  };

  const setRole = (role: UserRole, memberId?: string) => {
    setCurrentUserRole(role);
    if (role === 'member') {
      const resolved = memberId || activeMemberId || members[0]?.id || '';
      setActiveMemberId(resolved);
    }
  };

  const signOut = async () => {
    if (supabase) {
      const { error } = await supabase.auth.signOut();
      if (error) throw new Error(`Unable to sign out: ${error.message}`);
    }
    setCurrentUserRole('visitor');
    setActiveAgentIdState('');
    setCurrentAgentIdState('');
  };

  const createGroup = (name: string, fixedDailyAmount: number, cycleStartDate?: string, currency?: string, agentId?: string, scheduleSettings: Partial<GroupScheduleSettings> = {}): SusuGroup => {
    const currentAgentId = activeAgentId || '';
    const assignedAgentId = agentId || (currentUserRole === 'agent'? currentAgentId : (agentAccount?.id || agents[0]?.id || ''));
    const newGroup: SusuGroup = {
      id: `group-${Date.now()}`,
      agentId: assignedAgentId,
      name,
      fixedDailyAmount,
      currency: currency || 'GH₵',
      cycleStartDate: cycleStartDate || getNearestMonday(),
      startDate: cycleStartDate || getNearestMonday(),
      contributionFrequency: scheduleSettings.contributionFrequency || 'weekly',
      contributionIntervalDays: scheduleSettings.contributionIntervalDays ?? 7,
      contributionDays: scheduleSettings.contributionDays || [],
      payoutFrequency: scheduleSettings.payoutFrequency || scheduleSettings.contributionFrequency || 'weekly',
      payoutIntervalDays: scheduleSettings.payoutIntervalDays ?? scheduleSettings.contributionIntervalDays ?? 7,
      payoutDays: scheduleSettings.payoutDays || scheduleSettings.contributionDays || [],
      contributionTime: scheduleSettings.contributionTime,
      status: 'active',
      createdAt: formatDateStr(new Date()),
      paystackPublicKey: ''
    };
    setGroups(prev => [newGroup,...prev]);
    setActiveGroupId(newGroup.id);
    DatabaseService.createGroup(newGroup).catch(err => console.error('DatabaseService createGroup error:', err));
    return newGroup;
  };

  const updateGroupSettings = (settings: Partial<SusuGroup>, groupId?: string) => {
    const targetId = groupId || activeGroupId || group?.id;
    if (!targetId) return;
    setGroups(prev => prev.map(g => g.id === targetId? {...g,...settings } : g));
  };

  const updatePlatformPaymentConfig = async (config: Partial<SuperAdminPaymentConfig>) => {
    const next = { ...platformPaymentConfig, ...config };
    await DatabaseService.savePlatformPaymentConfig(next);
    setPlatformPaymentConfig(next);
    if (config.agentActivationFee!== undefined) {
      updatePlatformSettings({ agentActivationFee: config.agentActivationFee });
    }
  };


























const createAgent = async (data: Partial<AgentAccount>, password: string): Promise<{ requiresEmailConfirmation: boolean }> => {
  if (!supabase) throw new Error('Supabase is not configured.');
  const email = data.email?.trim().toLowerCase() || '';
  if (!email) throw new Error('Enter a valid email address.');

  const { data: existingAgent, error: existingAgentError } = await supabase
    .from('agent_accounts')
    .select('id')
    .eq('email', email)
    .maybeSingle();
  if (existingAgentError) throw existingAgentError;
  if (existingAgent) {
    throw new Error('An agent profile already exists for this email. Ask the administrator to securely link your existing account.');
  }

  const { data: authData, error: authError } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: window.location.origin,
      data: { first_name: data.firstName, surname: data.surname }
    }
  });
  if (authError) throw new Error(authError.message);
  if (!authData.user) throw new Error('Supabase did not return a user for this sign-up.');

  const newId = `agt-${Date.now()}`;
  const newAgent: AgentAccount = {
    ...INITIAL_AGENT_ACCOUNT,
    id: newId,
    licenseNumber: `SUSU-AGT-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
    activationFeeAmount: platformSettings.agentActivationFee,
    ...data,
    email,
  } as AgentAccount;
  await DatabaseService.saveAgentAccount(newAgent, authData.user.id);

  if (authData.session) {
    setAgents(prev => [newAgent, ...prev.filter(a => a.email.toLowerCase() !== email)]);
    setActiveAgentIdState(newAgent.id);
    setCurrentAgentIdState(newAgent.id);
    setCurrentUserRole('agent');
  }
  return { requiresEmailConfirmation: !authData.session };
};










  const registerAgentKyc = async (kycData: AgentKycData) => {
    const agent = agents.find(a => a.id === activeAgentId);
    if (!agent) throw new Error('No active agent account is selected.');
    const updatedAgent = {
      ...agent,
      kycData,
      isKycSubmitted: true,
      adminApprovalStatus: 'pending_admin_approval' as const,
      adminApprovedAt: undefined,
      adminReviewNotes: undefined,
      licenseNumber: agent.licenseNumber && !agent.licenseNumber.includes('Pending')
        ? agent.licenseNumber
        : `SUSU-AGT-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`
    };
    const savedAgent = await DatabaseService.submitAgentKyc(updatedAgent);
    setAgents(prev => prev.map(a => a.id === activeAgentId ? savedAgent : a));
  };

  const activateAgentAccount = async (_paymentMethod: string, txRef: string) => {
    const agent = agents.find(a => a.id === activeAgentId);
    if (!agent) throw new Error('No active agent account is selected.');
    const updatedAgent = {
      ...agent,
      isActivated: true,
      activationPaidAt: new Date().toISOString(),
      activationTxRef: txRef,
      adminApprovalStatus: agent.adminApprovalStatus === 'verified' || agent.adminApprovalStatus === 'rejected'
        ? agent.adminApprovalStatus
        : 'pending_admin_approval' as const,
      licenseNumber: agent.licenseNumber && !agent.licenseNumber.includes('Pending')
        ? agent.licenseNumber
        : `SUSU-AGT-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`
    };
    setAgents(prev => prev.map(a => a.id === activeAgentId ? updatedAgent : a));
    await DatabaseService.saveAgentAccount(updatedAgent);
  };

  const approveAgentKyc = async (agentId: string, notes?: string) => {
    const updatedAgent = await DatabaseService.setAgentKycReview(
      agentId,
      'verified',
      notes || 'KYC verified and approved by Admin.'
    );
    setAgents(prev => [updatedAgent, ...prev.filter(a => a.id !== agentId)]);
  };

  const rejectAgentKyc = async (agentId: string, reason: string) => {
    const updatedAgent = await DatabaseService.setAgentKycReview(agentId, 'rejected', reason);
    setAgents(prev => [updatedAgent, ...prev.filter(a => a.id !== agentId)]);
  };

  const updateAgentAccount = (agentIdOrPartial: string | Partial<AgentAccount>, partial?: Partial<AgentAccount>) => {
    if (typeof agentIdOrPartial === 'string') {
      const targetId = agentIdOrPartial;
      const data = partial || {};
      setAgents(prev => prev.map(a => a.id === targetId? {...a,...data } : a));
    } else {
      const data = agentIdOrPartial;
      const targetId = data.id || activeAgentId;
      setAgents(prev => {
        const existing = prev.find(a => a.id === targetId);
        const updated = existing ? { ...existing, ...data } : { ...INITIAL_AGENT_ACCOUNT, ...data, id: targetId };
        return [updated, ...prev.filter(a => a.id !== targetId)];
      });
    }
  };

  const updateAgentKyc = (agentIdOrKyc: string | Partial<AgentKycData>, kycData?: Partial<AgentKycData>) => {
    const targetId = typeof agentIdOrKyc === 'string'? agentIdOrKyc : activeAgentId;
    const data = typeof agentIdOrKyc === 'string'? (kycData || {}) : agentIdOrKyc;
    setAgents(prev => prev.map(a => {
      if (a.id === targetId) {
        const existingKyc = a.kycData || {
          fullName: `${a.firstName} ${a.surname}`.trim() || 'Agent Organizer',
          dob: '1990-01-01',
          cityCountry: 'Accra, Ghana',
          gender: 'female' as const,
          idCardType: 'ecowas_card' as const,
          idCardNumber: 'GHA-000000000-0',
          digitalAddress: 'GA-000-0000',
          residentialAddress: 'Accra, Ghana',
          occupation: 'Merchant / Agent',
          maritalStatus: 'single' as const,
          status: 'verified' as const
        };
        return {...a, kycData: {...existingKyc,...data } };
      }
      return a;
    }));
  };

  const deleteAgent = (agentIdOrOptions?: string | { resetGroup?: boolean }, options?: { resetGroup?: boolean }) => {
    let targetId = activeAgentId;
    let shouldResetGroup = false;
    if (typeof agentIdOrOptions === 'string') {
      targetId = agentIdOrOptions;
      shouldResetGroup = options?.resetGroup?? false;
    } else if (agentIdOrOptions && typeof agentIdOrOptions === 'object') {
      shouldResetGroup = agentIdOrOptions.resetGroup?? false;
    }
    const targetAgent = agents.find(a => a.id === targetId);
    if (targetAgent?.email) {
      setAgentRegistry(prev => {
        const next = {...prev };
        delete next[targetAgent.email.toLowerCase()];
        return next;
      });
    }
    DatabaseService.deleteAgent(targetId).catch(err => console.warn('Delete agent err:', err));
    setAgents(prev => prev.filter(a => a.id!== targetId));
    if (targetId === activeAgentId) {
      const remaining = agents.filter(a => a.id!== targetId);
      const nextId = remaining[0]?.id || '';
      setActiveAgentId(nextId);
    }
    if (shouldResetGroup) {
      const agentGroups = groups.filter(g => g.agentId === targetId);
      agentGroups.forEach(ag => deleteGroup(ag.id));
    }
  };

  const updateMemberProfile = (memberId: string, partial: Partial<GroupMember>) => setMembers(prev => prev.map(m => m.id === memberId? {...m,...partial } : m));
  const loginWithUniqueCode = (code: string): boolean => {
    const trimmed = code.trim().toUpperCase();
    const found = members.find(m => (m.uniqueCode && m.uniqueCode.toUpperCase() === trimmed) || (m.inviteToken && m.inviteToken.toLowerCase() === code.trim().toLowerCase()));
    if (found) { setRole('member', found.id); return true; }
    return false;
  };









const inviteMember = async (name: string, email: string, phone: string, slots: MemberSlotDraft[], targetGroupId?: string) => {
  const targetGroup = targetGroupId
    ? groups.find((candidate) => candidate.id === targetGroupId)
    : group;
  if (!targetGroup) throw new Error('Please select or create a Susu group first before inviting members.');
  if (slots.length < 1 || slots.length > 5) throw new Error('A member must have between one and five slots.');

  const groupSlots = memberSlots.filter((slot) => slot.groupId === targetGroup.id);
  const slotNames = new Set<string>();
  const payoutWeeks = new Set<number>();
  for (const slot of slots) {
    const normalizedName = slot.slotName.trim().toLocaleLowerCase();
    if (!normalizedName) throw new Error('Every slot needs a name.');
    if (slotNames.has(normalizedName)) throw new Error('Slot names must be unique for this member.');
    if (groupSlots.some((existing) => existing.slotName.trim().toLocaleLowerCase() === normalizedName)) {
      throw new Error(`The slot name "${slot.slotName.trim()}" is already used in this group.`);
    }
    const amountPerCycle = slot.amountPerCycle ?? slot.amountPerWeek;
    const payoutCycleNumber = slot.payoutCycleNumber ?? slot.payoutWeek;
    if (!Number.isFinite(amountPerCycle) || amountPerCycle <= 0) {
      throw new Error('Every slot amount per cycle must be greater than zero.');
    }
    if (!Number.isInteger(payoutCycleNumber) || payoutCycleNumber < 1) {
      throw new Error('Every payout cycle must be a positive whole number.');
    }
    if (payoutWeeks.has(payoutCycleNumber) || groupSlots.some((existing) => existing.payoutCycleNumber === payoutCycleNumber)) {
      throw new Error(`Payout cycle ${payoutCycleNumber} is already assigned in this group. Choose another cycle.`);
    }
    payoutWeeks.add(payoutCycleNumber);
    slotNames.add(normalizedName);
  }
  const { supabase } = await import('../services/db');
  if (!supabase) throw new Error('DB not ready');

  const uniqueCode = `SUSU-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
  const token = `invite-${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`;
  const newMemberId = `mem-${Date.now()}`;
  const groupMembers = members.filter(m => m.groupId === targetGroup.id);
  const position = groupMembers.length + 1;
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  const newMember: GroupMember = {
    id: newMemberId,
    groupId: targetGroup.id,
    userId: `usr-${newMemberId}`,
    name, email, phone,
    inviteStatus: 'pending',
    inviteToken: token,
    uniqueCode: uniqueCode,
    joinedAt: formatDateStr(new Date()),
    positionInRotation: position,
    reliabilityScore: 100,
    slotLocked: false
  };
  // 1. Save member - CHECK ERROR THIS TIME
  const { error: memberError } = await supabase.from('group_members').upsert({
    id: newMemberId,
    group_id: targetGroup.id,
    user_id: `usr-${newMemberId}`,
    name, email, phone,
    invite_status: 'pending',
    invite_token: token,
    unique_code: uniqueCode,
    joined_at: new Date().toISOString(),
    position_in_rotation: position,
    reliability_score: 100
  }, { onConflict: 'id' });

  if (memberError) {
    console.error('MEMBER SAVE FAILED:', memberError);
    alert(`Member NOT saved to Supabase: ${memberError.message}`);
    throw memberError;
  }

  let savedSlots: MemberSlot[];
  try {
    savedSlots = await DatabaseService.addMemberSlots(newMemberId, targetGroup.id, slots);
  } catch (error) {
    try {
      await DatabaseService.deleteMember(newMemberId);
    } catch (cleanupError) {
      console.error('Failed to clean up member after slot creation failed:', cleanupError);
    }
    throw error;
  }
  // 2. Save invite - CHECK ERROR
  const { error: inviteError } = await supabase.from('group_invites').insert({
    id: token,
    token: token,
    group_id: targetGroup.id,
    member_id: newMemberId,
    member_name: name,
    member_phone: phone,
    invited_email: email?.toLowerCase() || phone,
    member_email: email,
    position: position,
    status: 'pending',
    created_at: new Date().toISOString(),
    expires_at: expiresAt
  });

  if (inviteError) {
    console.error('INVITE SAVE FAILED:', inviteError);
    try {
      await DatabaseService.deleteMember(newMemberId);
    } catch (cleanupError) {
      console.error('Failed to clean up member after invite creation failed:', cleanupError);
      throw new Error(`Failed to save the invite (${inviteError.message}) and could not remove the pending member. Contact support before retrying.`);
    }
    throw new Error(`Failed to save the invite: ${inviteError.message}`);
  }

  setMembers((prev) => [...prev, newMember]);
  setMemberSlots((prev) => [...prev, ...savedSlots]);

  return { token, inviteUrl: `${window.location.origin}/invite/${token}`, uniqueCode };
};

const acceptInviteToken = async (
  token: string,
  name: string,
  phone: string,
  slotPayoutCycles: { slotId: string; payoutCycleNumber: number }[]
): Promise<boolean> => {
  try {
    const { supabase } = await import('../services/db');
    if (!supabase) {
      throw new Error('Supabase is not configured.');
    }

    const { data: invite, error: fetchError } = await supabase
      .from('group_invites')
      .select('*')
      .eq('token', token)
      .single();

    if (fetchError || !invite) {
      throw new Error(`Invitation could not be found: ${fetchError?.message || 'No matching invitation.'}`);
    }
    if (invite.status !== 'pending') {
      throw new Error('This invitation has already been used. Ask your agent for a new invitation.');
    }
    if (invite.expires_at && new Date(invite.expires_at) < new Date()) {
      throw new Error('This invitation has expired. Ask your agent for a new invitation.');
    }

    const [{ data: invitedSlots, error: invitedSlotsError }, { data: groupSlots, error: groupSlotsError }] = await Promise.all([
      supabase
        .from('member_slots')
        .select('id, member_id, group_id, payout_cycle_number')
        .eq('member_id', invite.member_id)
        .eq('group_id', invite.group_id),
      supabase
        .from('member_slots')
        .select('id, member_id, group_id, payout_cycle_number')
        .eq('group_id', invite.group_id)
    ]);
    if (invitedSlotsError) throw new Error(`Could not load your invited slots: ${invitedSlotsError.message}`);
    if (groupSlotsError) throw new Error(`Could not check available payout cycles: ${groupSlotsError.message}`);
    if (!invitedSlots?.length) throw new Error('No payout slots were found for this invitation. Contact your agent.');

    const invitedSlotIds = new Set(invitedSlots.map((slot) => slot.id));
    const requestedIds = new Set(slotPayoutCycles.map((selection) => selection.slotId));
    if (requestedIds.size !== slotPayoutCycles.length || requestedIds.size !== invitedSlotIds.size ||
      [...invitedSlotIds].some((slotId) => !requestedIds.has(slotId))) {
      throw new Error('Choose a payout cycle for each of your invited slots.');
    }

    const selectedCycles = slotPayoutCycles.map((selection) => selection.payoutCycleNumber);
    if (selectedCycles.some((cycleNumber) => !Number.isInteger(cycleNumber) || cycleNumber < 1) ||
      new Set(selectedCycles).size !== selectedCycles.length) {
      throw new Error('Each invited slot must have a different valid payout cycle.');
    }
    for (const selection of slotPayoutCycles) {
      const occupyingSlot = (groupSlots || []).find((slot) =>
        Number(slot.payout_cycle_number) === selection.payoutCycleNumber && slot.id !== selection.slotId
      );
      if (occupyingSlot) {
        throw new Error('One of those payout cycles is already assigned. Choose another available cycle and try again.');
      }
    }

    for (const selection of slotPayoutCycles) {
      const currentSlot = invitedSlots.find((slot) => slot.id === selection.slotId);
      if (Number(currentSlot?.payout_cycle_number) === selection.payoutCycleNumber) continue;
      try {
        await DatabaseService.updateMemberSlotPayoutCycle(
          selection.slotId,
          invite.group_id,
          invite.member_id,
          selection.payoutCycleNumber
        );
      } catch (error) {
        const detail = error instanceof Error ? error.message : 'Unknown database error.';
        if (detail.toLowerCase().includes('duplicate') || detail.toLowerCase().includes('unique')) {
          throw new Error('One of those payout cycles was just taken. Refresh the invitation and choose another available cycle.');
        }
        throw error;
      }
    }

    const { error: memberError } = await supabase
      .from('group_members')
      .update({
        invite_status: 'active',
        name: name,
        phone: phone
      })
      .eq('id', invite.member_id);

    if (memberError) throw new Error(`Could not activate your member account: ${memberError.message}`);

    const { data: acceptedInvite, error: updateInviteError } = await supabase
      .from('group_invites')
      .update({ status: 'accepted', accepted_at: new Date().toISOString() })
      .eq('token', token)
      .eq('status', 'pending')
      .select('id')
      .maybeSingle();
    if (updateInviteError) throw new Error(`Could not finish accepting the invitation: ${updateInviteError.message}`);
    if (!acceptedInvite) throw new Error('This invitation has already been used. Ask your agent for a new invitation.');

    setMemberSlots((prev) => prev.map((slot) => {
      const selected = slotPayoutCycles.find((selection) => selection.slotId === slot.id);
      return selected
        ? { ...slot, payoutCycleNumber: selected.payoutCycleNumber, payoutWeek: selected.payoutCycleNumber }
        : slot;
    }));
    setMembers((prev) => prev.map((member) =>
      member.inviteToken === token || member.id === invite.member_id
        ? { ...member, inviteStatus: 'active', name: name || member.name, phone: phone || member.phone, slotLocked: true }
        : member
    ));

    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error while accepting the invitation.';
    console.error('acceptInviteToken exception:', error);
    alert(message);
    return false;
  }
};











  const removeMember = (memberId: string) => {
    const target = members.find(m => m.id === memberId);
    if (!target) return;
    setMemberSlots((slots) => slots.filter((slot) => slot.memberId !== memberId));
    const targetGroupId = target.groupId;
    const remaining = members.filter(m => m.id!== memberId);
    let groupPos = 1;
    setMembers(remaining.map(m => {
      if (m.groupId === targetGroupId) {
        const updated = {...m, positionInRotation: groupPos };
        groupPos++;
        return updated;
      }
      return m;
    }));
  };

  const deleteGroup = (groupId?: string) => {
    const targetId = groupId || activeGroupId || group?.id;
    if (!targetId) return;
    setGroups(prev => prev.filter(g => g.id!== targetId));
    setMembers(prev => prev.filter(m => m.groupId!== targetId));
    setMemberSlots(prev => prev.filter(slot => slot.groupId !== targetId));
    setPayments(prev => prev.filter(p => p.groupId!== targetId));
    DatabaseService.deleteGroup(targetId).catch(err => console.warn('DB delete group err:', err));
    if (activeGroupId === targetId) {
      const remainingAgentGroups = groups.filter(g => g.id!== targetId && g.agentId === activeAgentId);
      setActiveGroupId(remainingAgentGroups[0]?.id || '');
    }
  };

  const markCashPayment = async (memberId: string, dateStr: string, slotIds: string[]) => {
    if (!group || !slotIds.length) throw new Error('Select at least one slot for this payment.');
    if (!isContributionPaymentDate(group, dateStr)) {
      throw new Error('This date is before the group contribution schedule starts.');
    }
    const allMemberSlots = memberSlots.filter(
      (slot) => slot.memberId === memberId && slot.groupId === group.id && slot.status !== 'defaulted'
    );
    const memberSlotsForPayment = memberSlots.filter(
      (slot) => slot.memberId === memberId && slot.groupId === group.id && slotIds.includes(slot.id) && slot.status !== 'defaulted'
    );
    if (memberSlotsForPayment.length !== slotIds.length) {
      throw new Error('One or more selected slots are no longer available. Refresh and try again.');
    }

    const paidAt = new Date().toISOString();
    const newPayments = memberSlotsForPayment.map((slot) => {
      const existing = payments.find((payment) =>
        payment.paymentDate === dateStr &&
        (payment.slotId === slot.id || (!payment.slotId && allMemberSlots.length === 1 && payment.memberId === memberId))
      );
      if (existing?.status === 'paid') {
        throw new Error(`${slot.slotName} is already paid for ${dateStr}.`);
      }
      const dailyAmount = getSlotDailyAmount(group, slot, dateStr);
      if (dailyAmount <= 0) throw new Error(`${slot.slotName} has no installment due on ${dateStr}.`);
      return {
        ...existing,
        id: existing?.id || `pay-${slot.id}-${dateStr}`,
        groupId: group.id,
        memberId,
        slotId: slot.id,
        paymentDate: dateStr,
        amount: dailyAmount,
        status: 'paid' as const,
        paymentMethod: 'cash_override' as const,
        paidAt
      };
    });

    await DatabaseService.savePayments(newPayments);
    setPayments((prev) => {
      const updatedById = new Map(newPayments.map((payment) => [payment.id, payment]));
      const next = prev.map((payment) => updatedById.get(payment.id) || payment);
      const existingIds = new Set(prev.map((payment) => payment.id));
      newPayments.forEach((payment) => {
        if (!existingIds.has(payment.id)) next.push(payment);
      });
      return next;
    });
  };

  const markSlotPaidOut = async (slotId: string) => {
    const slot = memberSlots.find((item) => item.id === slotId);
    if (!slot) throw new Error('The payout slot could not be found.');
    if (slot.status === 'paid_out') return;
    await DatabaseService.updateMemberSlotStatus(slotId, 'paid_out');
    setMemberSlots((prev) => prev.map((item) => item.id === slotId ? { ...item, status: 'paid_out' } : item));
  };

   const remindMember = async (memberId: string) => {
    const mem = members.find(m => m.id === memberId);
    if (!mem || !group) return;
     const dueDate = getUpcomingDailyDates(group, formatDateStr(new Date()), 1)[0];
     const memberDailyAmount = memberSlots
       .filter((slot) => slot.memberId === memberId && slot.groupId === group.id && slot.status !== 'defaulted')
       .reduce((total, slot) => total + getSlotDailyAmount(group, slot, dueDate), 0);
     const text = `Hi ${mem.name}, please make your daily contribution installment of ${group.currency}${memberDailyAmount.toFixed(2)} by ${dueDate}.`;
    try {
      const { supabase } = await import('../services/db');
      if (supabase) {
        await supabase.from('notifications').insert({
          member_id: memberId,
          group_id: mem.groupId,
          title: 'Payment Reminder',
          description: text,
          message: text,
          type: 'payment_reminder',
          read: false
        });
      }
    } catch(e){ console.error(e) }
  };











  const sendAgentMessage = async (groupId: string, memberId: string, message: string) => {
    const newMsg: AgentMessage = {
      id: `msg-${Date.now()}`,
      agentId: activeAgentId || 'agent-1',
      groupId,
      memberId,
      senderRole: 'agent',
      message,
      createdAt: new Date().toISOString(),
      read: false,
    };
    setAgentMessages(prev => [newMsg, ...prev]);
    const targetMembers = memberId === 'all' ? members.filter(m => m.groupId === groupId) : members.filter(m => m.id === memberId);
    
    try {
      const { supabase } = await import('../services/db');
      if (supabase && targetMembers.length > 0) {
        const payload = targetMembers.map(mem => ({
          member_id: mem.id,
          group_id: groupId,
          agent_id: activeAgentId,
          title: `Message from Agent`,
          description: message.slice(0, 60),
          message: message,
          type: 'info',
          read: false
        }));
        await supabase.from('notifications').insert(payload);
      }
    } catch(e){ console.warn(e) }
  };



  const processPayment = async (memberId: string, dates: string[], method: PaymentMethod, paystackRef?: string, feePaid = 0) => {
    if (!group || dates.length === 0) throw new Error('Payment could not be saved because its group or payment dates are missing.');
    if (dates.some((date) => !isContributionPaymentDate(group, date))) {
      throw new Error('One or more payment dates are before this group contribution schedule starts.');
    }
    const ref = paystackRef || generatePaystackReference();
    const paidTimestamp = new Date().toISOString();
    const platformFee = method === 'paystack' ? feePaid : 0;
    const memberSlotsForPayment = memberSlots.filter(
      (slot) => slot.memberId === memberId && slot.groupId === group.id && slot.status !== 'defaulted'
    );
    if (!memberSlotsForPayment.length) throw new Error('No contribution slots are configured for this member.');
    const updatedPayments = memberSlotsForPayment.flatMap((slot) => dates
      .filter((date) => !payments.some((payment) =>
        payment.paymentDate === date &&
        payment.status === 'paid' &&
        (payment.slotId === slot.id || (!payment.slotId && memberSlotsForPayment.length === 1 && payment.memberId === memberId))
      ))
      .filter((date) => getSlotDailyAmount(group, slot, date) > 0)
      .map((date) => {
        const existing = payments.find((payment) =>
          payment.paymentDate === date &&
          (payment.slotId === slot.id || (!payment.slotId && memberSlotsForPayment.length === 1 && payment.memberId === memberId))
        );
        return {
          ...existing,
          id: existing?.id || `pay-${slot.id}-${date}`,
          groupId: group.id,
          memberId,
          slotId: slot.id,
          paymentDate: date,
          amount: getSlotDailyAmount(group, slot, date),
          platformFee: 0,
          status: 'paid' as const,
          paymentMethod: method,
          paidAt: paidTimestamp
        };
      }));
    if (!updatedPayments.length) throw new Error('There are no unpaid daily installments to record for the selected dates.');
    if (updatedPayments.length > 0) {
      updatedPayments[0].platformFee = platformFee;
      if (method === 'paystack') updatedPayments[0].paystackReference = ref;
    }

    await DatabaseService.savePayments(updatedPayments);
    setPayments(prev => {
      const updatedById = new Map(updatedPayments.map(payment => [payment.id, payment]));
      const next = prev.map(payment => updatedById.get(payment.id) || payment);
      const existingIds = new Set(prev.map(payment => payment.id));
      updatedPayments.forEach(payment => {
        if (!existingIds.has(payment.id)) next.push(payment);
      });
      return next;
    });
  };

  const refreshMemberPayments = async (memberId: string) => {
    const refreshedPayments = await DatabaseService.loadMemberPayments(memberId);
    setPayments(prev => [
      ...prev.filter(payment => payment.memberId !== memberId),
      ...refreshedPayments
    ]);
  };

  const reorderCalendar = (fromIndex: number, toIndex: number) => {
    if (!group) return;
    const currentWeekIdx = schedule.findIndex(s => s.status === 'current');
    const safeCurrentIdx = currentWeekIdx >= 0? currentWeekIdx : 0;
    const groupMembers = members.filter(m => m.groupId === group.id);
    const reorderedGroupMembers = reorderRotationQueue(groupMembers, fromIndex, toIndex, safeCurrentIdx);
    setMembers(prev => {
      const others = prev.filter(m => m.groupId!== group.id);
      return [...others,...reorderedGroupMembers];
    });
  };

  const shuffleCalendar = () => {
    if (!group) return;
    const currentWeekIdx = schedule.findIndex(s => s.status === 'current');
    const safeCurrentIdx = currentWeekIdx >= 0? currentWeekIdx : 0;
    const groupMembers = members.filter(m => m.groupId === group.id);
    const shuffledGroupMembers = shuffleFutureRotation(groupMembers, safeCurrentIdx);
    setMembers(prev => {
      const others = prev.filter(m => m.groupId!== group.id);
      return [...others,...shuffledGroupMembers];
    });
  };

  const selectRotationSlot = (memberId: string, targetCycleNumber: number, roleOverride?: UserRole) => {
    const member = members.find(m => m.id === memberId);
    if (!member) return { success: false, message: 'Member not found' };
    const effectiveRole = roleOverride || currentUserRole;
    const isMemberRole = effectiveRole === 'member';
    const isSlotLocked = member.slotLocked?? (member.inviteStatus === 'active' &&!!member.positionInRotation);
    if (isMemberRole && isSlotLocked) {
      return { success: false, message: 'Your rotation slot is permanently locked. Contact your Agent.' };
    }
    const currentCycleIdx = schedule.findIndex(s => s.status === 'current');
    const safeCurrentCycleNumber = currentCycleIdx >= 0? currentCycleIdx + 1 : 1;
    if (targetCycleNumber <= safeCurrentCycleNumber && currentCycleIdx >= 0) {
      return { success: false, message: `Cycle #${targetCycleNumber} is active or completed.` };
    }
    setMembers(prevMembers => {
      const occupant = prevMembers.find(m => m.groupId === member.groupId && m.positionInRotation === targetCycleNumber && m.id!== memberId);
      return prevMembers.map(m => {
        if (m.id === memberId) return {...m, positionInRotation: targetCycleNumber, slotLocked: true };
        if (occupant && m.id === occupant.id) return {...m, positionInRotation: member.positionInRotation };
        return m;
      });
    });
    return { success: true, message: `Successfully locked in Cycle #${targetCycleNumber}.` };
  };

  const addFeedPost = (title: string, body: string, visibility: 'public' | 'group') => {
    const authorName = currentUserRole === 'super_admin'? 'Super Admin' : (group?.name? `${group.name} Organizer` : 'Agent Organizer');
    const authorRole = currentUserRole === 'super_admin'? 'platform' : 'agent';
    setPosts(prev => [{ id: `post-${Date.now()}`, authorName, authorRole, title, body, publishedAt: new Date().toISOString(), visibility, likesCount: 0 },...prev]);
  };

  const resetSystemData = () => {
    setGroups([]);
    setActiveGroupId('');
    setMembers([]);
    setMemberSlots([]);
    setPayments([]);
    setPosts([]);
    setNotifications([]);
    setAgents([]);
    setActiveAgentId('');
    setAgentPaymentConfigs({});
    setPlatformPaymentConfig({...INITIAL_PLATFORM_PAYMENT_CONFIG, agentActivationFee: platformSettings.agentActivationFee });
    setCurrentUserRole('visitor');
    setActiveMemberId('');
    setAgentRegistry({});
    setCurrentAgentIdState('');
    DatabaseService.purgeDatabase().catch(e => console.warn(e));
  };
  const resetDemoData = resetSystemData;
  const getMemberReliability = (memberId: string): number => {
    const memberPayments = payments.filter(p => p.memberId === memberId);
    if (!memberPayments.length) return 100;
    return Math.round((memberPayments.filter(p => p.status === 'paid').length / memberPayments.length) * 100);
  };

  return (
    <SusuContext.Provider value={{
      isAgentAuthReady,
      currentUserRole, activeMemberId, activeUser: getActiveUser(), group, groups, myGroups, myMembers, myPayments, activeGroupId, setActiveGroupId, members, memberSlots, schedule, payments, posts,
      agentAccount, agents, activeAgentId, setActiveAgentId, createAgent, signOut, refreshAgentAccount, refreshAgents, agentPaymentConfig, platformPaymentConfig, platformSettings,
      setRole, createGroup, updateGroupSettings, updateAgentPaymentConfig, updateAgentPaymentConfigForAgent, updatePlatformPaymentConfig, updatePlatformSettings,
      registerAgentKyc, activateAgentAccount, approveAgentKyc, rejectAgentKyc, updateAgentAccount, updateAgentKyc, deleteAgent,
      updateMemberProfile, loginWithUniqueCode, inviteMember, acceptInviteToken, removeMember, deleteGroup,
      markCashPayment, markSlotPaidOut, processPayment, refreshMemberPayments, reorderCalendar, remindMember, shuffleCalendar, addFeedPost, resetDemoData, resetSystemData,
      getMemberReliability, selectRotationSlot, liveSupportConfig, updateLiveSupportConfig, agentMessages, sendAgentMessage,
      notifications, markNotificationAsRead, markAllNotificationsAsRead, addNotification, clearAllNotifications, broadcastAgentNotification
    }}>
      {children}
    </SusuContext.Provider>
  );
};

export const useSusu = (): SusuContextType => {
  const context = useContext(SusuContext);
  if (!context) throw new Error('useSusu must be used within a SusuProvider');
  return context;
};