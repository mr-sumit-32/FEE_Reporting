import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const [hasAdmin, setHasAdmin] = useState(true);

  const checkHasAdmin = useCallback(async () => {
    const { data, error } = await supabase.rpc('has_active_admin');
    if (!error && typeof data === 'boolean') {
      setHasAdmin(data);
    }
  }, []);

  const fetchOrProvisionProfile = useCallback(async (authUser) => {
    if (!authUser) {
      setProfile(null);
      setProfileLoading(false);
      return null;
    }

    setProfileLoading(true);
    const { data, error } = await supabase
      .from('fees')
      .select('*')
      .eq('auth_user_id', authUser.id)
      .maybeSingle();

    if (error) {
      setProfileLoading(false);
      return null;
    }

    if (data) {
      setProfile(data);
      setProfileLoading(false);
      return data;
    }

    // Auto-provision from signUp metadata if present
    const meta = authUser.user_metadata || {};
    if (meta.bootstrap_admin) {
      const { data: adminProfile } = await supabase.rpc('bootstrap_first_admin', {
        p_full_name: meta.full_name || 'Admin',
        p_city: meta.city || 'HQ',
        p_zone: meta.zone || 'North'
      });
      if (adminProfile) {
        setProfile(adminProfile);
        setHasAdmin(true);
        setProfileLoading(false);
        return adminProfile;
      }
    } else if (meta.existing_fee_id) {
      const { data: claimed } = await supabase.rpc('claim_fee_profile', {
        p_fee_id: meta.existing_fee_id
      });
      if (claimed) {
        setProfile(claimed);
        setProfileLoading(false);
        return claimed;
      }
    } else if (meta.full_name && meta.city && meta.zone) {
      const { data: created } = await supabase.rpc('create_fee_profile', {
        p_full_name: meta.full_name,
        p_contact: meta.contact || '',
        p_city: meta.city,
        p_zone: meta.zone
      });
      if (created) {
        setProfile(created);
        setProfileLoading(false);
        return created;
      }
    }

    setProfile(null);
    setProfileLoading(false);
    return null;
  }, []);

  useEffect(() => {
    let mounted = true;
    checkHasAdmin();

    supabase.auth.getSession().then(({ data: { session: currentSession } }) => {
      if (!mounted) return;
      setSession(currentSession);
      setLoading(false);
      if (currentSession?.user) {
        fetchOrProvisionProfile(currentSession.user);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      setLoading(false);
      if (nextSession?.user) {
        fetchOrProvisionProfile(nextSession.user);
      } else {
        setProfile(null);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [fetchOrProvisionProfile]);

  const signIn = async (email, password) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { error };
    if (data.user) await fetchOrProvisionProfile(data.user);
    return { data };
  };

  const invokeEmployeeAuth = async (payload) => {
    const { data, error } = await supabase.functions.invoke('employee-auth', { body: payload });
    if (error) {
      let msg = error.message;
      try {
        if (error.context) {
          const body = await error.context.json();
          if (body?.error) msg = body.error;
        }
      } catch {
        // ignore JSON parse errors
      }
      return { error: { message: msg } };
    }
    if (data?.error) return { error: { message: data.error } };
    if (data?.session) {
      await supabase.auth.setSession({
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token
      });
      if (data.user) await fetchOrProvisionProfile(data.user);
    }
    return { data };
  };

  const signInWithBizom = (bizomId, password) =>
    invokeEmployeeAuth({ action: 'login', bizomId, password });

  const activateBizom = ({ bizomId, password, email }) =>
    invokeEmployeeAuth({ action: 'activate', bizomId, password, email });

  const signUp = async ({ email, password, fullName, contact, city, zone, existingFeeId, bootstrapAdmin }) => {
    const metadata = bootstrapAdmin
      ? { bootstrap_admin: true, full_name: fullName, city, zone }
      : existingFeeId
        ? { existing_fee_id: existingFeeId.trim().toUpperCase() }
        : { full_name: fullName, contact, city, zone };

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: metadata }
    });
    if (error) return { error };

    if (data.session && data.user) {
      const linked = await fetchOrProvisionProfile(data.user);
      if (!linked && existingFeeId) {
        return { error: { message: 'Account created, but could not claim that FEE ID. Please check the ID or create a new profile.' } };
      }
    }
    return { data };
  };

  const claimProfile = async (feeId) => {
    const { data, error } = await supabase.rpc('claim_fee_profile', { p_fee_id: feeId });
    if (error) return { error };
    setProfile(data);
    return { data };
  };

  const createProfile = async ({ fullName, contact, city, zone }) => {
    const { data, error } = await supabase.rpc('create_fee_profile', {
      p_full_name: fullName,
      p_contact: contact,
      p_city: city,
      p_zone: zone
    });
    if (error) return { error };
    setProfile(data);
    return { data };
  };

  const bootstrapFirstAdmin = async ({ fullName, city, zone }) => {
    const { data, error } = await supabase.rpc('bootstrap_first_admin', {
      p_full_name: fullName || 'Admin',
      p_city: city || 'HQ',
      p_zone: zone || 'North'
    });
    if (error) return { error };
    setProfile(data);
    setHasAdmin(true);
    return { data };
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        profile,
        loading,
        profileLoading,
        hasAdmin,
        isManager: profile?.role === 'manager',
        signIn,
        signInWithBizom,
        activateBizom,
        signUp,
        claimProfile,
        createProfile,
        bootstrapFirstAdmin,
        signOut,
        refreshProfile: () => fetchOrProvisionProfile(session?.user)
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
