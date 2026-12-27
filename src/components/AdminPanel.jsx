import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { parseOutletMasterCsv } from '../lib/outletCsvImport';
import { parseEmployeeMasterCsv } from '../lib/employeeCsvImport';
import { DEFAULT_REPORT_CARDS, fetchDailyReportConfig } from '../lib/dailyReportConfig';
import PerfumeLoader from './PerfumeLoader';

const ZONES = ['North', 'South', 'East', 'West', 'Central'];

export default function AdminPanel() {
  const { profile, isManager, refreshProfile } = useAuth();
  const [section, setSection] = useState('fees'); // 'fees' | 'outlets' | 'activities' | 'announcements'
  const [fees, setFees] = useState([]);
  const [outlets, setOutlets] = useState([]);
  const [activityForms, setActivityForms] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [reportCards, setReportCards] = useState(DEFAULT_REPORT_CARDS);
  const [newCardDraft, setNewCardDraft] = useState({ title: '', subtitle: '' });
  const [cardFieldDrafts, setCardFieldDrafts] = useState({});
  const [savingReportConfig, setSavingReportConfig] = useState(false);
  const [viewingResponsesForm, setViewingResponsesForm] = useState(null);
  const [formResponses, setFormResponses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState({ type: '', text: '' });

  // Filters & Pagination
  const [feeSearch, setFeeSearch] = useState('');
  const [outletSearch, setOutletSearch] = useState('');
  const [outletZoneFilter, setOutletZoneFilter] = useState('');
  const [outletLinkFilter, setOutletLinkFilter] = useState(''); // '' | 'unassigned' | 'assigned'
  const [outletPage, setOutletPage] = useState(0);
  const [outletsTotal, setOutletsTotal] = useState(0);
  const [importingCsv, setImportingCsv] = useState('');
  const csvInputRef = useRef(null);
  const [importingFeeCsv, setImportingFeeCsv] = useState('');
  const feeCsvInputRef = useRef(null);
  const [bulkLinkFeeId, setBulkLinkFeeId] = useState('');
  const [bulkLinking, setBulkLinking] = useState(false);

  // Create Employee form
  const [newFee, setNewFee] = useState({
    fee_id: '', full_name: '', contact: '', email: '', city: '', zone: 'North', role: 'fee',
    daily_target_default: 0, monthly_target: 0
  });

  // Create Activity Form state
  const [newActivity, setNewActivity] = useState({
    title: '', description: '', target_zone: 'All', due_date: ''
  });
  const [activityFields, setActivityFields] = useState([
    { id: 'field_1', label: 'Perfume Trials Conducted', type: 'number', required: true, options: [] }
  ]);
  const [draftField, setDraftField] = useState({
    label: '', type: 'text', required: false, optionsText: ''
  });

  // Create Announcement state
  const [newAnnouncement, setNewAnnouncement] = useState({
    title: '', message: '', priority: 'Normal', target_zone: 'All'
  });

  // Modals
  const [editingFee, setEditingFee] = useState(null);
  const [editingOutlet, setEditingOutlet] = useState(null);

  const showNotice = (type, text) => setNotice({ type, text });

  const loadOutletsPage = useCallback(async (
    page = outletPage,
    search = outletSearch,
    zone = outletZoneFilter,
    linkFilter = outletLinkFilter
  ) => {
    const PAGE_SIZE = 50;
    let q = supabase
      .from('outlets')
      .select('*', { count: 'exact' })
      .order('store_name')
      .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);

    if (zone) q = q.eq('zone', zone);
    if (linkFilter === 'unassigned') q = q.is('assigned_fee_id', null);
    if (linkFilter === 'assigned') q = q.not('assigned_fee_id', 'is', null);

    const safe = search.trim().replace(/[,%()]/g, ' ').trim();
    if (safe) {
      q = q.or(`outlet_id.ilike.%${safe}%,store_name.ilike.%${safe}%,city.ilike.%${safe}%,state_name.ilike.%${safe}%,beat_name.ilike.%${safe}%`);
    }

    const { data, count, error } = await q;
    if (error) showNotice('error', error.message);
    else {
      setOutlets(data || []);
      setOutletsTotal(count ?? (data?.length || 0));
    }
  }, [outletPage, outletSearch, outletZoneFilter, outletLinkFilter]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [feeRes, actRes, annRes, cfgCards] = await Promise.all([
      supabase.from('fees').select('*').order('fee_id'),
      supabase.from('activity_forms').select('*').order('created_at', { ascending: false }),
      supabase.from('announcements').select('*').order('created_at', { ascending: false }),
      fetchDailyReportConfig(supabase)
    ]);
    if (feeRes.error) showNotice('error', feeRes.error.message);
    else setFees(feeRes.data || []);

    if (!actRes.error) setActivityForms(actRes.data || []);
    if (!annRes.error) setAnnouncements(annRes.data || []);
    setReportCards(cfgCards);

    await loadOutletsPage(0, '', '', '');
    setLoading(false);
  }, []);

  useEffect(() => {
    if (isManager) loadAll();
  }, [isManager, loadAll]);

  useEffect(() => {
    if (!isManager) return;
    const t = setTimeout(() => {
      loadOutletsPage(outletPage, outletSearch, outletZoneFilter, outletLinkFilter);
    }, 200);
    // --- Activity Forms Actions ---
  const handleAddActivityField = () => {
    const label = draftField.label.trim();
    if (!label) return;
    const id = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || `field_${Date.now()}`;
    const options = draftField.type === 'select'
      ? draftField.optionsText.split(',').map((s) => s.trim()).filter(Boolean)
      : [];
    setActivityFields((prev) => [...prev, { id, label, type: draftField.type, required: draftField.required, options }]);
    setDraftField({ label: '', type: 'text', required: false, optionsText: '' });
  };

  const handleCreateActivityForm = async (e) => {
    e.preventDefault();
    if (activityFields.length === 0) {
      return showNotice('error', 'Add at least one field to the activity form.');
    }
    const { error } = await supabase.from('activity_forms').insert([{
      title: newActivity.title.trim(),
      description: newActivity.description.trim(),
      target_zone: newActivity.target_zone,
      due_date: newActivity.due_date || null,
      fields: activityFields,
      is_active: true,
      created_by: profile?.fee_id || null
    }]);
    if (error) return showNotice('error', error.message);
    setNewActivity({ title: '', description: '', target_zone: 'All', due_date: '' });
    setActivityFields([{ id: 'notes', label: 'Activity Notes', type: 'text', required: true, options: [] }]);
    showNotice('success', `Created activity form "${newActivity.title}"`);
    loadAll();
  };

  const handleToggleActivityForm = async (form) => {
    const { error } = await supabase
      .from('activity_forms')
      .update({ is_active: !form.is_active })
      .eq('id', form.id);
    if (error) return showNotice('error', error.message);
    loadAll();
  };

  const handleDeleteActivityForm = async (form) => {
    if (!window.confirm(`Delete activity form "${form.title}" and all its responses?`)) return;
    const { error } = await supabase.from('activity_forms').delete().eq('id', form.id);
    if (error) return showNotice('error', error.message);
    showNotice('success', `Deleted activity form "${form.title}"`);
    loadAll();
  };

  const handleViewFormResponses = async (form) => {
    setViewingResponsesForm(form);
    const { data } = await supabase
      .from('activity_responses')
      .select('*, fees(full_name)')
      .eq('form_id', form.id)
      .order('submitted_at', { ascending: false });
    setFormResponses(data || []);
  };

  // --- Announcements Actions ---
  const handleCreateAnnouncement = async (e) => {
    e.preventDefault();
    const { error } = await supabase.from('announcements').insert([{
      title: newAnnouncement.title.trim(),
      message: newAnnouncement.message.trim(),
      priority: newAnnouncement.priority,
      target_zone: newAnnouncement.target_zone,
      is_active: true,
      created_by: profile?.fee_id || null
    }]);
    if (error) return showNotice('error', error.message);
    setNewAnnouncement({ title: '', message: '', priority: 'Normal', target_zone: 'All' });
    showNotice('success', 'Announcement posted to the board!');
    loadAll();
  };

  const handleToggleAnnouncement = async (ann) => {
    const { error } = await supabase
      .from('announcements')
      .update({ is_active: !ann.is_active })
      .eq('id', ann.id);
    if (error) return showNotice('error', error.message);
    loadAll();
  };

  const handleDeleteAnnouncement = async (ann) => {
    if (!window.confirm(`Delete announcement "${ann.title}"?`)) return;
    const { error } = await supabase.from('announcements').delete().eq('id', ann.id);
    if (error) return showNotice('error', error.message);
    showNotice('success', 'Announcement deleted');
    loadAll();
  };

  // --- Daily Report Builder Actions ---
  const handleAddReportCard = (e) => {
    e.preventDefault();
    const title = newCardDraft.title.trim();
    if (!title) return;
    const id = `custom_${title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${Date.now().toString().slice(-4)}`;
    setReportCards((prev) => [
      ...prev,
      { id, title, subtitle: newCardDraft.subtitle.trim(), enabled: true, is_core: false, fields: [] }
    ]);
    setNewCardDraft({ title: '', subtitle: '' });
  };

  const updateReportCard = (cardId, patch) => {
    setReportCards((prev) => prev.map((c) => (c.id === cardId ? { ...c, ...patch } : c)));
  };

  const moveReportCard = (index, dir) => {
    setReportCards((prev) => {
      const target = index + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return copy;
    });
  };

  const updateCardField = (cardId, fieldKey, patch) => {
    setReportCards((prev) =>
      prev.map((c) =>
        c.id === cardId
          ? { ...c, fields: c.fields.map((f) => (f.key === fieldKey ? { ...f, ...patch } : f)) }
          : c
      )
    );
  };

  const removeCardField = (cardId, fieldKey) => {
    setReportCards((prev) =>
      prev.map((c) =>
        c.id === cardId ? { ...c, fields: c.fields.filter((f) => f.key !== fieldKey) } : c
      )
    );
  };

  const handleAddFieldToCard = (cardId) => {
    const draft = cardFieldDrafts[cardId] || { label: '', type: 'text', required: false, optionsText: '' };
    const label = draft.label.trim();
    if (!label) return;
    const key = `custom_${label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}_${Date.now().toString().slice(-3)}`;
    const options = draft.type === 'select'
      ? draft.optionsText.split(',').map((s) => s.trim()).filter(Boolean)
      : [];
    setReportCards((prev) =>
      prev.map((c) =>
        c.id === cardId
          ? { ...c, fields: [...c.fields, { key, label, type: draft.type, required: Boolean(draft.required), enabled: true, is_core: false, options }] }
          : c
      )
    );
    setCardFieldDrafts((prev) => ({ ...prev, [cardId]: { label: '', type: 'text', required: false, optionsText: '' } }));
  };

  const handleSaveReportConfig = async () => {
    setSavingReportConfig(true);
    const { error } = await supabase
      .from('daily_report_config')
      .upsert({
        id: 'default',
        cards: reportCards,
        updated_by: profile?.fee_id || null,
        updated_at: new Date().toISOString()
      }, { onConflict: 'id' });
    setSavingReportConfig(false);
    if (error) return showNotice('error', error.message);
    showNotice('success', 'Daily Report layout saved! Employees will see these updated cards and required fields.');
  };

  const handleResetReportConfig = async () => {
    if (!window.confirm('Reset Daily Report cards & fields back to default?')) return;
    setReportCards(DEFAULT_REPORT_CARDS);
    setSavingReportConfig(true);
    const { error } = await supabase
      .from('daily_report_config')
      .upsert({
        id: 'default',
        cards: DEFAULT_REPORT_CARDS,
        updated_by: profile?.fee_id || null,
        updated_at: new Date().toISOString()
      }, { onConflict: 'id' });
    setSavingReportConfig(false);
    if (error) return showNotice('error', error.message);
    showNotice('success', 'Daily Report layout reset to default.');
  };

  return () => clearTimeout(t);
  }, [isManager, outletPage, outletSearch, outletZoneFilter, outletLinkFilter, loadOutletsPage]);

  const activeFieldEmployees = useMemo(
    () => fees.filter((f) => f.status === 'Active' && f.role === 'fee'),
    [fees]
  );

  const filteredFees = useMemo(() => {
    const q = feeSearch.trim().toLowerCase();
    if (!q) return fees;
    return fees.filter((f) =>
      [f.fee_id, f.full_name, f.city, f.zone, f.email, f.role]
        .some((v) => String(v || '').toLowerCase().includes(q))
    );
  }, [fees, feeSearch]);

  if (!isManager) {
    // --- Activity Forms Actions ---
  const handleAddActivityField = () => {
    const label = draftField.label.trim();
    if (!label) return;
    const id = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || `field_${Date.now()}`;
    const options = draftField.type === 'select'
      ? draftField.optionsText.split(',').map((s) => s.trim()).filter(Boolean)
      : [];
    setActivityFields((prev) => [...prev, { id, label, type: draftField.type, required: draftField.required, options }]);
    setDraftField({ label: '', type: 'text', required: false, optionsText: '' });
  };

  const handleCreateActivityForm = async (e) => {
    e.preventDefault();
    if (activityFields.length === 0) {
      return showNotice('error', 'Add at least one field to the activity form.');
    }
    const { error } = await supabase.from('activity_forms').insert([{
      title: newActivity.title.trim(),
      description: newActivity.description.trim(),
      target_zone: newActivity.target_zone,
      due_date: newActivity.due_date || null,
      fields: activityFields,
      is_active: true,
      created_by: profile?.fee_id || null
    }]);
    if (error) return showNotice('error', error.message);
    setNewActivity({ title: '', description: '', target_zone: 'All', due_date: '' });
    setActivityFields([{ id: 'notes', label: 'Activity Notes', type: 'text', required: true, options: [] }]);
    showNotice('success', `Created activity form "${newActivity.title}"`);
    loadAll();
  };

  const handleToggleActivityForm = async (form) => {
    const { error } = await supabase
      .from('activity_forms')
      .update({ is_active: !form.is_active })
      .eq('id', form.id);
    if (error) return showNotice('error', error.message);
    loadAll();
  };

  const handleDeleteActivityForm = async (form) => {
    if (!window.confirm(`Delete activity form "${form.title}" and all its responses?`)) return;
    const { error } = await supabase.from('activity_forms').delete().eq('id', form.id);
    if (error) return showNotice('error', error.message);
    showNotice('success', `Deleted activity form "${form.title}"`);
    loadAll();
  };

  const handleViewFormResponses = async (form) => {
    setViewingResponsesForm(form);
    const { data } = await supabase
      .from('activity_responses')
      .select('*, fees(full_name)')
      .eq('form_id', form.id)
      .order('submitted_at', { ascending: false });
    setFormResponses(data || []);
  };

  // --- Announcements Actions ---
  const handleCreateAnnouncement = async (e) => {
    e.preventDefault();
    const { error } = await supabase.from('announcements').insert([{
      title: newAnnouncement.title.trim(),
      message: newAnnouncement.message.trim(),
      priority: newAnnouncement.priority,
      target_zone: newAnnouncement.target_zone,
      is_active: true,
      created_by: profile?.fee_id || null
    }]);
    if (error) return showNotice('error', error.message);
    setNewAnnouncement({ title: '', message: '', priority: 'Normal', target_zone: 'All' });
    showNotice('success', 'Announcement posted to the board!');
    loadAll();
  };

  const handleToggleAnnouncement = async (ann) => {
    const { error } = await supabase
      .from('announcements')
      .update({ is_active: !ann.is_active })
      .eq('id', ann.id);
    if (error) return showNotice('error', error.message);
    loadAll();
  };

  const handleDeleteAnnouncement = async (ann) => {
    if (!window.confirm(`Delete announcement "${ann.title}"?`)) return;
    const { error } = await supabase.from('announcements').delete().eq('id', ann.id);
    if (error) return showNotice('error', error.message);
    showNotice('success', 'Announcement deleted');
    loadAll();
  };

  // --- Daily Report Builder Actions ---
  const handleAddReportCard = (e) => {
    e.preventDefault();
    const title = newCardDraft.title.trim();
    if (!title) return;
    const id = `custom_${title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${Date.now().toString().slice(-4)}`;
    setReportCards((prev) => [
      ...prev,
      { id, title, subtitle: newCardDraft.subtitle.trim(), enabled: true, is_core: false, fields: [] }
    ]);
    setNewCardDraft({ title: '', subtitle: '' });
  };

  const updateReportCard = (cardId, patch) => {
    setReportCards((prev) => prev.map((c) => (c.id === cardId ? { ...c, ...patch } : c)));
  };

  const moveReportCard = (index, dir) => {
    setReportCards((prev) => {
      const target = index + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return copy;
    });
  };

  const updateCardField = (cardId, fieldKey, patch) => {
    setReportCards((prev) =>
      prev.map((c) =>
        c.id === cardId
          ? { ...c, fields: c.fields.map((f) => (f.key === fieldKey ? { ...f, ...patch } : f)) }
          : c
      )
    );
  };

  const removeCardField = (cardId, fieldKey) => {
    setReportCards((prev) =>
      prev.map((c) =>
        c.id === cardId ? { ...c, fields: c.fields.filter((f) => f.key !== fieldKey) } : c
      )
    );
  };

  const handleAddFieldToCard = (cardId) => {
    const draft = cardFieldDrafts[cardId] || { label: '', type: 'text', required: false, optionsText: '' };
    const label = draft.label.trim();
    if (!label) return;
    const key = `custom_${label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}_${Date.now().toString().slice(-3)}`;
    const options = draft.type === 'select'
      ? draft.optionsText.split(',').map((s) => s.trim()).filter(Boolean)
      : [];
    setReportCards((prev) =>
      prev.map((c) =>
        c.id === cardId
          ? { ...c, fields: [...c.fields, { key, label, type: draft.type, required: Boolean(draft.required), enabled: true, is_core: false, options }] }
          : c
      )
    );
    setCardFieldDrafts((prev) => ({ ...prev, [cardId]: { label: '', type: 'text', required: false, optionsText: '' } }));
  };

  const handleSaveReportConfig = async () => {
    setSavingReportConfig(true);
    const { error } = await supabase
      .from('daily_report_config')
      .upsert({
        id: 'default',
        cards: reportCards,
        updated_by: profile?.fee_id || null,
        updated_at: new Date().toISOString()
      }, { onConflict: 'id' });
    setSavingReportConfig(false);
    if (error) return showNotice('error', error.message);
    showNotice('success', 'Daily Report layout saved! Employees will see these updated cards and required fields.');
  };

  const handleResetReportConfig = async () => {
    if (!window.confirm('Reset Daily Report cards & fields back to default?')) return;
    setReportCards(DEFAULT_REPORT_CARDS);
    setSavingReportConfig(true);
    const { error } = await supabase
      .from('daily_report_config')
      .upsert({
        id: 'default',
        cards: DEFAULT_REPORT_CARDS,
        updated_by: profile?.fee_id || null,
        updated_at: new Date().toISOString()
      }, { onConflict: 'id' });
    setSavingReportConfig(false);
    if (error) return showNotice('error', error.message);
    showNotice('success', 'Daily Report layout reset to default.');
  };

  return (
      <div className="max-w-xl mx-auto bg-white p-6 rounded-xl border border-red-200 text-center text-sm text-red-700">
        Access denied. Admin privileges are required to view the Admin Console.
      </div>
    );
  }

  // --- Employee Actions ---
  const handleImportEmployeeCsv = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setImportingFeeCsv('Reading CSV...');
      const text = await file.text();
      const parsed = parseEmployeeMasterCsv(text);
      if (parsed.length === 0) {
        showNotice('error', 'No valid employee rows found. Ensure columns include FEE ID and FEE Name.');
        setImportingFeeCsv('');
        return;
      }

      setImportingFeeCsv(`Importing ${parsed.length} employees...`);
      const { error } = await supabase
        .from('fees')
        .upsert(parsed, { onConflict: 'fee_id' });

      if (error) {
        showNotice('error', `Employee import failed: ${error.message}`);
        return;
      }

      showNotice('success', `Loaded ${parsed.length} employee(s) from ${file.name}`);
      await loadAll();
    } finally {
      setImportingFeeCsv('');
      if (feeCsvInputRef.current) feeCsvInputRef.current.value = '';
    }
  };

  const handleAddFee = async (e) => {
    e.preventDefault();
    const maxNum = fees.reduce((max, f) => {
      const m = f.fee_id?.match(/(\d+)$/);
      return m ? Math.max(max, Number(m[1])) : max;
    }, 0);
    const fee_id = newFee.fee_id.trim().toUpperCase() || `FEE-${String(maxNum + 1).padStart(3, '0')}`;

    const { error } = await supabase.from('fees').insert([{
      fee_id,
      full_name: newFee.full_name.trim(),
      contact: newFee.contact.trim(),
      email: newFee.email.trim() || null,
      city: newFee.city.trim(),
      zone: newFee.zone,
      role: newFee.role,
      daily_target_default: Number(newFee.daily_target_default || 0),
      monthly_target: Number(newFee.monthly_target || 0),
      status: 'Active'
    }]);

    if (error) return showNotice('error', error.message);
    setNewFee({
      fee_id: '', full_name: '', contact: '', email: '', city: '', zone: 'North', role: 'fee',
      daily_target_default: 0, monthly_target: 0
    });
    showNotice('success', `Created ${newFee.full_name} (${fee_id})`);
    loadAll();
  };

  const handleSaveFee = async (e) => {
    e.preventDefault();
    if (!editingFee) return;
    const { error } = await supabase
      .from('fees')
      .update({
        full_name: editingFee.full_name.trim(),
        contact: editingFee.contact.trim(),
        email: editingFee.email?.trim() || null,
        city: editingFee.city.trim(),
        zone: editingFee.zone,
        role: editingFee.role,
        daily_target_default: Number(editingFee.daily_target_default || 0),
        monthly_target: Number(editingFee.monthly_target || 0),
        status: editingFee.status
      })
      .eq('fee_id', editingFee.fee_id);

    if (error) return showNotice('error', error.message);
    showNotice('success', `Updated ${editingFee.fee_id}`);
    setEditingFee(null);
    await loadAll();
    if (editingFee.fee_id === profile?.fee_id) refreshProfile();
  };

  const handleResetFeePassword = async (fee) => {
    const newPwd = window.prompt(`Enter new password (min 6 characters) for ${fee.full_name} (${fee.fee_id}):`);
    if (!newPwd) return;
    if (newPwd.length < 6) return showNotice('error', 'Password must be at least 6 characters.');
    const { data, error } = await supabase.functions.invoke('employee-auth', {
      body: { action: 'admin_reset_password', bizomId: fee.fee_id, password: newPwd }
    });
    if (error || data?.error) {
      return showNotice('error', data?.error || error?.message || 'Password reset failed');
    }
    showNotice('success', `Password reset for ${fee.full_name} (${fee.fee_id})`);
  };

  const handleUnlinkFee = async (fee) => {
    if (!window.confirm(`Unlink login account from ${fee.full_name} (${fee.fee_id})?`)) return;
    const { error } = await supabase
      .from('fees')
      .update({ auth_user_id: null })
      .eq('fee_id', fee.fee_id);
    if (error) return showNotice('error', error.message);
    showNotice('success', `Unlinked auth account for ${fee.fee_id}`);
    loadAll();
  };

  const handleDeleteFee = async (fee) => {
    if (fee.fee_id === profile?.fee_id) {
      return showNotice('error', 'You cannot delete your own active admin profile.');
    }
    if (!window.confirm(`Delete ${fee.full_name} (${fee.fee_id})? This fails if they have existing reports.`)) return;
    const { error } = await supabase.from('fees').delete().eq('fee_id', fee.fee_id);
    if (error) return showNotice('error', error.message);
    showNotice('success', `Deleted ${fee.fee_id}`);
    loadAll();
  };

  // --- Store Onboarding (Outlet Master CSV Only) & Outlet Linking ---
  const handleImportOutletCsv = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setImportingCsv('Reading CSV...');
      const text = await file.text();
      const parsed = parseOutletMasterCsv(text);
      if (parsed.length === 0) {
        showNotice('error', 'No valid outlet rows found in CSV.');
        setImportingCsv('');
        return;
      }

      const CHUNK = 250;
      setImportingCsv('Clearing previous outlets...');
      const { error: delErr } = await supabase
        .from('outlets')
        .delete()
        .neq('outlet_id', '');
      if (delErr) {
        showNotice('error', `Failed to clear previous outlets: ${delErr.message}`);
        setImportingCsv('');
        return;
      }

      for (let i = 0; i < parsed.length; i += CHUNK) {
        const batch = parsed.slice(i, i + CHUNK);
        setImportingCsv(`Importing ${Math.min(i + CHUNK, parsed.length)} / ${parsed.length}...`);
        const { error } = await supabase
          .from('outlets')
          .insert(batch);
        if (error) {
          showNotice('error', `Import failed at row ${i}: ${error.message}`);
          setImportingCsv('');
          return;
        }
      }

      showNotice('success', `Replaced previous outlets with ${parsed.length.toLocaleString()} outlets from ${file.name}`);
      setOutletPage(0);
      await loadOutletsPage(0, outletSearch, outletZoneFilter, outletLinkFilter);
    } finally {
      setImportingCsv('');
      if (csvInputRef.current) csvInputRef.current.value = '';
    }
  };

  const handleAutoLinkByCity = async () => {
    setBulkLinking(true);
    let linkedCount = 0;
    for (const f of activeFieldEmployees) {
      if (!f.city?.trim()) continue;
      const { data, error } = await supabase
        .from('outlets')
        .update({ assigned_fee_id: f.fee_id })
        .is('assigned_fee_id', null)
        .ilike('city', f.city.trim())
        .select('outlet_id');
      if (!error && data) linkedCount += data.length;
    }
    setBulkLinking(false);
    showNotice('success', `Auto-linked ${linkedCount.toLocaleString()} unassigned outlet(s) by matching city.`);
    loadOutletsPage(outletPage, outletSearch, outletZoneFilter, outletLinkFilter);
  };

  const handleBulkLinkFiltered = async () => {
    if (!bulkLinkFeeId) return showNotice('error', 'Select an employee to bulk-link.');
    setBulkLinking(true);
    let q = supabase.from('outlets').update({ assigned_fee_id: bulkLinkFeeId });
    if (outletZoneFilter) q = q.eq('zone', outletZoneFilter);
    if (outletLinkFilter === 'unassigned') q = q.is('assigned_fee_id', null);
    if (outletLinkFilter === 'assigned') q = q.not('assigned_fee_id', 'is', null);
    const safe = outletSearch.trim().replace(/[,%()]/g, ' ').trim();
    if (safe) {
      q = q.or(`outlet_id.ilike.%${safe}%,store_name.ilike.%${safe}%,city.ilike.%${safe}%,state_name.ilike.%${safe}%,beat_name.ilike.%${safe}%`);
    }
    const { data, error } = await q.select('outlet_id');
    setBulkLinking(false);
    if (error) return showNotice('error', error.message);
    showNotice('success', `Linked ${data?.length || 0} matching outlet(s) to ${bulkLinkFeeId}.`);
    loadOutletsPage(outletPage, outletSearch, outletZoneFilter, outletLinkFilter);
  };

  const handleQuickLinkOutlet = async (outletId, feeId) => {
    const { error } = await supabase
      .from('outlets')
      .update({ assigned_fee_id: feeId || null })
      .eq('outlet_id', outletId);
    if (error) return showNotice('error', error.message);
    setOutlets((prev) =>
      prev.map((o) => (o.outlet_id === outletId ? { ...o, assigned_fee_id: feeId || null } : o))
    );
    showNotice('success', feeId ? `Linked outlet ${outletId} to ${feeId}` : `Unlinked outlet ${outletId}`);
  };

  const handleSaveOutlet = async (e) => {
    e.preventDefault();
    if (!editingOutlet) return;
    const { error } = await supabase
      .from('outlets')
      .update({
        assigned_fee_id: editingOutlet.assigned_fee_id || null,
        status: editingOutlet.status
      })
      .eq('outlet_id', editingOutlet.outlet_id);

    if (error) return showNotice('error', error.message);
    showNotice('success', `Updated outlet ${editingOutlet.outlet_id}`);
    setEditingOutlet(null);
    loadOutletsPage(outletPage, outletSearch, outletZoneFilter, outletLinkFilter);
  };

  // --- Activity Forms Actions ---
  const handleAddActivityField = () => {
    const label = draftField.label.trim();
    if (!label) return;
    const id = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || `field_${Date.now()}`;
    const options = draftField.type === 'select'
      ? draftField.optionsText.split(',').map((s) => s.trim()).filter(Boolean)
      : [];
    setActivityFields((prev) => [...prev, { id, label, type: draftField.type, required: draftField.required, options }]);
    setDraftField({ label: '', type: 'text', required: false, optionsText: '' });
  };

  const handleCreateActivityForm = async (e) => {
    e.preventDefault();
    if (activityFields.length === 0) {
      return showNotice('error', 'Add at least one field to the activity form.');
    }
    const { error } = await supabase.from('activity_forms').insert([{
      title: newActivity.title.trim(),
      description: newActivity.description.trim(),
      target_zone: newActivity.target_zone,
      due_date: newActivity.due_date || null,
      fields: activityFields,
      is_active: true,
      created_by: profile?.fee_id || null
    }]);
    if (error) return showNotice('error', error.message);
    setNewActivity({ title: '', description: '', target_zone: 'All', due_date: '' });
    setActivityFields([{ id: 'notes', label: 'Activity Notes', type: 'text', required: true, options: [] }]);
    showNotice('success', `Created activity form "${newActivity.title}"`);
    loadAll();
  };

  const handleToggleActivityForm = async (form) => {
    const { error } = await supabase
      .from('activity_forms')
      .update({ is_active: !form.is_active })
      .eq('id', form.id);
    if (error) return showNotice('error', error.message);
    loadAll();
  };

  const handleDeleteActivityForm = async (form) => {
    if (!window.confirm(`Delete activity form "${form.title}" and all its responses?`)) return;
    const { error } = await supabase.from('activity_forms').delete().eq('id', form.id);
    if (error) return showNotice('error', error.message);
    showNotice('success', `Deleted activity form "${form.title}"`);
    loadAll();
  };

  const handleViewFormResponses = async (form) => {
    setViewingResponsesForm(form);
    const { data } = await supabase
      .from('activity_responses')
      .select('*, fees(full_name)')
      .eq('form_id', form.id)
      .order('submitted_at', { ascending: false });
    setFormResponses(data || []);
  };

  // --- Announcements Actions ---
  const handleCreateAnnouncement = async (e) => {
    e.preventDefault();
    const { error } = await supabase.from('announcements').insert([{
      title: newAnnouncement.title.trim(),
      message: newAnnouncement.message.trim(),
      priority: newAnnouncement.priority,
      target_zone: newAnnouncement.target_zone,
      is_active: true,
      created_by: profile?.fee_id || null
    }]);
    if (error) return showNotice('error', error.message);
    setNewAnnouncement({ title: '', message: '', priority: 'Normal', target_zone: 'All' });
    showNotice('success', 'Announcement posted to the board!');
    loadAll();
  };

  const handleToggleAnnouncement = async (ann) => {
    const { error } = await supabase
      .from('announcements')
      .update({ is_active: !ann.is_active })
      .eq('id', ann.id);
    if (error) return showNotice('error', error.message);
    loadAll();
  };

  const handleDeleteAnnouncement = async (ann) => {
    if (!window.confirm(`Delete announcement "${ann.title}"?`)) return;
    const { error } = await supabase.from('announcements').delete().eq('id', ann.id);
    if (error) return showNotice('error', error.message);
    showNotice('success', 'Announcement deleted');
    loadAll();
  };

  // --- Daily Report Builder Actions ---
  const handleAddReportCard = (e) => {
    e.preventDefault();
    const title = newCardDraft.title.trim();
    if (!title) return;
    const id = `custom_${title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${Date.now().toString().slice(-4)}`;
    setReportCards((prev) => [
      ...prev,
      { id, title, subtitle: newCardDraft.subtitle.trim(), enabled: true, is_core: false, fields: [] }
    ]);
    setNewCardDraft({ title: '', subtitle: '' });
  };

  const updateReportCard = (cardId, patch) => {
    setReportCards((prev) => prev.map((c) => (c.id === cardId ? { ...c, ...patch } : c)));
  };

  const moveReportCard = (index, dir) => {
    setReportCards((prev) => {
      const target = index + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return copy;
    });
  };

  const updateCardField = (cardId, fieldKey, patch) => {
    setReportCards((prev) =>
      prev.map((c) =>
        c.id === cardId
          ? { ...c, fields: c.fields.map((f) => (f.key === fieldKey ? { ...f, ...patch } : f)) }
          : c
      )
    );
  };

  const removeCardField = (cardId, fieldKey) => {
    setReportCards((prev) =>
      prev.map((c) =>
        c.id === cardId ? { ...c, fields: c.fields.filter((f) => f.key !== fieldKey) } : c
      )
    );
  };

  const handleAddFieldToCard = (cardId) => {
    const draft = cardFieldDrafts[cardId] || { label: '', type: 'text', required: false, optionsText: '' };
    const label = draft.label.trim();
    if (!label) return;
    const key = `custom_${label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}_${Date.now().toString().slice(-3)}`;
    const options = draft.type === 'select'
      ? draft.optionsText.split(',').map((s) => s.trim()).filter(Boolean)
      : [];
    setReportCards((prev) =>
      prev.map((c) =>
        c.id === cardId
          ? { ...c, fields: [...c.fields, { key, label, type: draft.type, required: Boolean(draft.required), enabled: true, is_core: false, options }] }
          : c
      )
    );
    setCardFieldDrafts((prev) => ({ ...prev, [cardId]: { label: '', type: 'text', required: false, optionsText: '' } }));
  };

  const handleSaveReportConfig = async () => {
    setSavingReportConfig(true);
    const { error } = await supabase
      .from('daily_report_config')
      .upsert({
        id: 'default',
        cards: reportCards,
        updated_by: profile?.fee_id || null,
        updated_at: new Date().toISOString()
      }, { onConflict: 'id' });
    setSavingReportConfig(false);
    if (error) return showNotice('error', error.message);
    showNotice('success', 'Daily Report layout saved! Employees will see these updated cards and required fields.');
  };

  const handleResetReportConfig = async () => {
    if (!window.confirm('Reset Daily Report cards & fields back to default?')) return;
    setReportCards(DEFAULT_REPORT_CARDS);
    setSavingReportConfig(true);
    const { error } = await supabase
      .from('daily_report_config')
      .upsert({
        id: 'default',
        cards: DEFAULT_REPORT_CARDS,
        updated_by: profile?.fee_id || null,
        updated_at: new Date().toISOString()
      }, { onConflict: 'id' });
    setSavingReportConfig(false);
    if (error) return showNotice('error', error.message);
    showNotice('success', 'Daily Report layout reset to default.');
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
        <div>
          <h2 className="text-base font-bold text-slate-900">Admin Console</h2>
          <p className="text-xs text-slate-500">
            Manage employee onboarding, Outlet Master CSV onboarding, and outlet-to-employee linking
          </p>
        </div>

        <div className="flex gap-1 bg-stone-100 p-1 rounded-xl overflow-x-auto no-scrollbar w-full md:w-auto">
          {[
            ['fees', `Employees (${fees.length})`],
            ['outlets', `Store Onboarding & Linking (${outletsTotal.toLocaleString()})`],
            ['activities', `Activity Forms (${activityForms.length})`],
            ['announcements', `Announcements (${announcements.length})`],
            ['report_builder', `Daily Report Builder (${reportCards.length})`]
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 ${
                section === id ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {notice.text && (
        <div
          className={`p-3 rounded-lg text-sm font-medium border flex items-center justify-between ${
            notice.type === 'success'
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-red-50 text-red-700 border-red-200'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice({ type: '', text: '' })} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      {loading ? (
        <PerfumeLoader label="Preparing Admin Console..." />
      ) : (
        <>
          {/* EMPLOYEES SECTION */}
          {section === 'fees' && (
            <div className="space-y-6">
              <form onSubmit={handleAddFee} className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-blue-700">Onboard New Employee / Admin</h3>
                  <div>
                    <input
                      ref={feeCsvInputRef}
                      type="file"
                      accept=".csv"
                      onChange={handleImportEmployeeCsv}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={Boolean(importingFeeCsv)}
                      onClick={() => feeCsvInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-medium hover:bg-slate-900 disabled:opacity-50"
                    >
                      {importingFeeCsv || 'Upload Employee CSV'}
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 md:grid-cols-7 gap-2">
                  <input placeholder="FEE ID (e.g. IBEL0100)" value={newFee.fee_id}
                    onChange={(e) => setNewFee({ ...newFee, fee_id: e.target.value })}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  <input required placeholder="Full Name *" value={newFee.full_name}
                    onChange={(e) => setNewFee({ ...newFee, full_name: e.target.value })}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  <input placeholder="Phone" value={newFee.contact}
                    onChange={(e) => setNewFee({ ...newFee, contact: e.target.value })}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  <input type="email" placeholder="Email" value={newFee.email}
                    onChange={(e) => setNewFee({ ...newFee, email: e.target.value })}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  <input required placeholder="City *" value={newFee.city}
                    onChange={(e) => setNewFee({ ...newFee, city: e.target.value })}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  <select value={newFee.zone}
                    onChange={(e) => setNewFee({ ...newFee, zone: e.target.value })}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                    {ZONES.map((z) => <option key={z}>{z}</option>)}
                  </select>
                  <select value={newFee.role}
                    onChange={(e) => setNewFee({ ...newFee, role: e.target.value })}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                    <option value="fee">Role: FEE</option>
                    <option value="manager">Role: Admin</option>
                  </select>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
                  <input type="number" min="0" placeholder="Monthly Target (₹)" value={newFee.monthly_target || ''}
                    onChange={(e) => {
                      const monthly = Number(e.target.value || 0);
                      setNewFee({
                        ...newFee,
                        monthly_target: e.target.value,
                        daily_target_default: monthly > 0 ? Math.round(monthly / 26) : 0
                      });
                    }}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  <input type="number" min="0" placeholder="Daily Target (auto /26)" value={newFee.daily_target_default || ''}
                    onChange={(e) => setNewFee({ ...newFee, daily_target_default: e.target.value })}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                  <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700">
                    Onboard Employee
                  </button>
                </div>
              </form>

              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
                <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-sm text-slate-800">All Employees</span>
                  <input
                    placeholder="Search name, ID, city..."
                    value={feeSearch}
                    onChange={(e) => setFeeSearch(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs w-56"
                  />
                </div>
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-xs text-slate-600 uppercase">
                    <tr>
                      <th className="p-3">ID</th>
                      <th className="p-3">Name</th>
                      <th className="p-3">City / Zone</th>
                      <th className="p-3">Role</th>
                      <th className="p-3">Login</th>
                      <th className="p-3">Status</th>
                      <th className="p-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredFees.map((f) => (
                      <tr key={f.fee_id}>
                        <td className="p-3 font-mono text-xs">{f.fee_id}</td>
                        <td className="p-3 font-medium">
                          {f.full_name}
                          {f.email && <div className="text-xs text-slate-400">{f.email}</div>}
                        </td>
                        <td className="p-3">{f.city} ({f.zone})</td>
                        <td className="p-3">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                            f.role === 'manager' ? 'bg-blue-50 text-blue-700' : 'bg-slate-100 text-slate-700'
                          }`}>
                            {f.role === 'manager' ? 'Admin' : 'FEE'}
                          </span>
                        </td>
                        <td className="p-3 text-xs">
                          {f.auth_user_id ? (
                            <span className="text-emerald-600 font-medium">Linked</span>
                          ) : (
                            <span className="text-amber-600">Unlinked</span>
                          )}
                        </td>
                        <td className="p-3">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                            f.status === 'Active' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                          }`}>
                            {f.status}
                          </span>
                        </td>
                        <td className="p-3 text-right space-x-2 whitespace-nowrap">
                          <button type="button" onClick={() => setEditingFee({ ...f })}
                            className="text-xs font-medium text-blue-600 hover:underline">Edit</button>
                          {f.auth_user_id && (
                            <button type="button" onClick={() => handleResetFeePassword(f)}
                              className="text-xs font-medium text-stone-700 hover:underline">Reset Pwd</button>
                          )}
                          {f.auth_user_id && f.fee_id !== profile?.fee_id && (
                            <button type="button" onClick={() => handleUnlinkFee(f)}
                              className="text-xs font-medium text-amber-600 hover:underline">Unlink</button>
                          )}
                          {f.fee_id !== profile?.fee_id && (
                            <button type="button" onClick={() => handleDeleteFee(f)}
                              className="text-xs font-medium text-red-600 hover:underline">Delete</button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* OUTLET MASTER ONBOARDING & LINKING SECTION */}
          {section === 'outlets' && (
            <div className="space-y-6">
              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-emerald-700">
                    Store Onboarding via Outlet Master CSV
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Stores are onboarded exclusively from your Outlet Master CSV. Uploading a new file replaces all previous outlet data.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={bulkLinking}
                    onClick={handleAutoLinkByCity}
                    className="px-3.5 py-2 rounded-lg bg-stone-900 text-amber-200 text-xs font-semibold hover:bg-stone-800 disabled:opacity-50"
                  >
                    {bulkLinking ? 'Linking...' : 'Auto-Link Unassigned by City'}
                  </button>
                  <input
                    ref={csvInputRef}
                    type="file"
                    accept=".csv"
                    onChange={handleImportOutletCsv}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={Boolean(importingCsv)}
                    onClick={() => csvInputRef.current?.click()}
                    className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {importingCsv || 'Upload Outlet Master CSV'}
                  </button>
                </div>
              </div>

              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-stone-700">
                  Bulk Link Filtered Outlets ({outletsTotal.toLocaleString()} matching):
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={bulkLinkFeeId}
                    onChange={(e) => setBulkLinkFeeId(e.target.value)}
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                  >
                    <option value="">Select Employee (FEE)</option>
                    {activeFieldEmployees.map((f) => (
                      <option key={f.fee_id} value={f.fee_id}>{f.full_name} ({f.city})</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={bulkLinking || !bulkLinkFeeId}
                    onClick={handleBulkLinkFiltered}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 disabled:opacity-40"
                  >
                    Link All Matching
                  </button>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-x-auto">
                <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-sm text-slate-800">
                    Outlets ({outletsTotal.toLocaleString()})
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={outletLinkFilter}
                      onChange={(e) => { setOutletLinkFilter(e.target.value); setOutletPage(0); }}
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                    >
                      <option value="">All Link States</option>
                      <option value="unassigned">Unlinked Only</option>
                      <option value="assigned">Linked Only</option>
                    </select>
                    <select
                      value={outletZoneFilter}
                      onChange={(e) => { setOutletZoneFilter(e.target.value); setOutletPage(0); }}
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                    >
                      <option value="">All Zones</option>
                      {ZONES.map((z) => <option key={z}>{z}</option>)}
                    </select>
                    <input
                      placeholder="Search outlet ID, store, city, beat..."
                      value={outletSearch}
                      onChange={(e) => { setOutletSearch(e.target.value); setOutletPage(0); }}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs w-56"
                    />
                  </div>
                </div>
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-xs text-slate-600 uppercase">
                    <tr>
                      <th className="p-3">Outlet ID</th>
                      <th className="p-3">Store Name</th>
                      <th className="p-3">City / Zone</th>
                      <th className="p-3">Beat / State</th>
                      <th className="p-3">Linked Employee (FEE)</th>
                      <th className="p-3">Status</th>
                      <th className="p-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {outlets.map((o) => (
                      <tr key={o.outlet_id}>
                        <td className="p-3 font-mono text-xs">{o.outlet_id}</td>
                        <td className="p-3 font-medium">
                          {o.store_name}
                          {o.owner_name && (
                            <div className="text-xs text-slate-400">
                              {o.owner_name} {o.phone_number ? `· ${o.phone_number}` : ''}
                            </div>
                          )}
                        </td>
                        <td className="p-3">{o.city} ({o.zone})</td>
                        <td className="p-3 text-xs text-slate-600">
                          {[o.beat_name, o.state_name].filter(Boolean).join(' · ') || '-'}
                        </td>
                        <td className="p-3">
                          <select
                            aria-label={`Link FEE for ${o.outlet_id}`}
                            value={o.assigned_fee_id || ''}
                            onChange={(e) => handleQuickLinkOutlet(o.outlet_id, e.target.value)}
                            className="rounded-lg border border-slate-300 px-2 py-1 text-xs bg-white max-w-[180px]"
                          >
                            <option value="">Unlinked</option>
                            {activeFieldEmployees.map((f) => (
                              <option key={f.fee_id} value={f.fee_id}>
                                {f.full_name} ({f.city})
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-3">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                            o.status === 'Active' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                          }`}>
                            {o.status}
                          </span>
                        </td>
                        <td className="p-3 text-right whitespace-nowrap">
                          <button type="button" onClick={() => setEditingOutlet({ ...o })}
                            className="text-xs font-medium text-blue-600 hover:underline">Status</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="p-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                  <span>
                    Page {outletPage + 1} of {Math.max(1, Math.ceil(outletsTotal / 50))}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={outletPage === 0}
                      onClick={() => setOutletPage((p) => Math.max(0, p - 1))}
                      className="px-2.5 py-1 rounded border border-slate-300 disabled:opacity-40"
                    >
                      Prev
                    </button>
                    <button
                      type="button"
                      disabled={(outletPage + 1) * 50 >= outletsTotal}
                      onClick={() => setOutletPage((p) => p + 1)}
                      className="px-2.5 py-1 rounded border border-slate-300 disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ACTIVITY FORMS SECTION */}
          {section === 'activities' && (
            <div className="space-y-6">
              <form onSubmit={handleCreateActivityForm} className="bg-white p-5 rounded-2xl border border-stone-200 shadow-sm space-y-4">
                <h3 className="text-sm font-semibold text-stone-900">Create Activity Form</h3>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <input required placeholder="Activity Title * (e.g. Weekend Oud Sampling)" value={newActivity.title}
                    onChange={(e) => setNewActivity({ ...newActivity, title: e.target.value })}
                    className="sm:col-span-2 rounded-xl border border-stone-300 px-3 py-2 text-sm" />
                  <select value={newActivity.target_zone}
                    onChange={(e) => setNewActivity({ ...newActivity, target_zone: e.target.value })}
                    className="rounded-xl border border-stone-300 px-3 py-2 text-sm bg-white">
                    <option value="All">All Zones</option>
                    {ZONES.map((z) => <option key={z} value={z}>{z} Zone</option>)}
                  </select>
                  <input type="date" value={newActivity.due_date}
                    onChange={(e) => setNewActivity({ ...newActivity, due_date: e.target.value })}
                    className="rounded-xl border border-stone-300 px-3 py-2 text-sm" />
                </div>
                <textarea rows={2} placeholder="Instructions / description for FEEs" value={newActivity.description}
                  onChange={(e) => setNewActivity({ ...newActivity, description: e.target.value })}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm" />

                <div className="bg-stone-50 p-4 rounded-xl border border-stone-200 space-y-3">
                  <div className="text-xs font-semibold text-stone-700">Form Fields ({activityFields.length})</div>
                  <div className="flex flex-wrap gap-2">
                    {activityFields.map((f, idx) => (
                      <span key={`${f.id}_${idx}`} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-stone-200 text-xs">
                        <strong>{f.label}</strong>
                        <span className="text-stone-400">({f.type}{f.required ? ', req' : ''})</span>
                        <button type="button" onClick={() => setActivityFields((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-red-500 hover:text-red-700 font-bold ml-1">×</button>
                      </span>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <input placeholder="Field Label" value={draftField.label}
                      onChange={(e) => setDraftField({ ...draftField, label: e.target.value })}
                      className="sm:col-span-4 rounded-lg border border-stone-300 px-3 py-1.5 text-xs bg-white" />
                    <select value={draftField.type}
                      onChange={(e) => setDraftField({ ...draftField, type: e.target.value })}
                      className="sm:col-span-2 rounded-lg border border-stone-300 px-2 py-1.5 text-xs bg-white">
                      <option value="text">Text</option>
                      <option value="number">Number</option>
                      <option value="select">Dropdown</option>
                      <option value="checkbox">Checkbox</option>
                    </select>
                    {draftField.type === 'select' && (
                      <input placeholder="Options (comma-separated)" value={draftField.optionsText}
                        onChange={(e) => setDraftField({ ...draftField, optionsText: e.target.value })}
                        className="sm:col-span-3 rounded-lg border border-stone-300 px-3 py-1.5 text-xs bg-white" />
                    )}
                    <label className="sm:col-span-2 flex items-center gap-1.5 text-xs text-stone-700">
                      <input type="checkbox" checked={draftField.required}
                        onChange={(e) => setDraftField({ ...draftField, required: e.target.checked })} />
                      Required
                    </label>
                    <button type="button" onClick={handleAddActivityField}
                      className="px-3 py-1.5 rounded-lg bg-stone-800 text-white text-xs font-medium hover:bg-stone-900">
                      + Add Field
                    </button>
                  </div>
                </div>

                <button type="submit" className="px-5 py-2 rounded-xl bg-stone-900 text-amber-200 text-sm font-semibold hover:bg-stone-800">
                  Publish Activity Form
                </button>
              </form>

              <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-x-auto">
                <div className="p-4 border-b border-stone-100 font-semibold text-sm text-stone-800">
                  Published Activity Forms
                </div>
                {activityForms.length === 0 ? (
                  <p className="p-6 text-center text-sm text-stone-500">No activity forms created yet.</p>
                ) : (
                  <table className="w-full text-sm text-left">
                    <thead className="bg-stone-50 text-xs text-stone-600 uppercase">
                      <tr>
                        <th className="p-3">Title</th>
                        <th className="p-3">Zone</th>
                        <th className="p-3">Fields</th>
                        <th className="p-3">Due</th>
                        <th className="p-3">Status</th>
                        <th className="p-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {activityForms.map((f) => (
                        <tr key={f.id}>
                          <td className="p-3 font-medium">{f.title}</td>
                          <td className="p-3">{f.target_zone}</td>
                          <td className="p-3 text-xs text-stone-600">{(f.fields || []).length} field(s)</td>
                          <td className="p-3 text-xs">{f.due_date || '-'}</td>
                          <td className="p-3">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                              f.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-stone-100 text-stone-600'
                            }`}>
                              {f.is_active ? 'Active' : 'Paused'}
                            </span>
                          </td>
                          <td className="p-3 text-right space-x-2 whitespace-nowrap">
                            <button type="button" onClick={() => handleViewFormResponses(f)}
                              className="text-xs font-medium text-blue-600 hover:underline">Responses</button>
                            <button type="button" onClick={() => handleToggleActivityForm(f)}
                              className="text-xs font-medium text-amber-700 hover:underline">
                              {f.is_active ? 'Pause' : 'Activate'}
                            </button>
                            <button type="button" onClick={() => handleDeleteActivityForm(f)}
                              className="text-xs font-medium text-red-600 hover:underline">Delete</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* ANNOUNCEMENTS SECTION */}
          {section === 'announcements' && (
            <div className="space-y-6">
              <form onSubmit={handleCreateAnnouncement} className="bg-white p-5 rounded-2xl border border-stone-200 shadow-sm space-y-3">
                <h3 className="text-sm font-semibold text-amber-800">Post New Announcement</h3>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <input required placeholder="Announcement Title *" value={newAnnouncement.title}
                    onChange={(e) => setNewAnnouncement({ ...newAnnouncement, title: e.target.value })}
                    className="sm:col-span-2 rounded-xl border border-stone-300 px-3 py-2 text-sm" />
                  <select value={newAnnouncement.priority}
                    onChange={(e) => setNewAnnouncement({ ...newAnnouncement, priority: e.target.value })}
                    className="rounded-xl border border-stone-300 px-3 py-2 text-sm bg-white">
                    <option value="Normal">Priority: Normal</option>
                    <option value="Important">Priority: Important</option>
                    <option value="Urgent">Priority: Urgent</option>
                  </select>
                  <select value={newAnnouncement.target_zone}
                    onChange={(e) => setNewAnnouncement({ ...newAnnouncement, target_zone: e.target.value })}
                    className="rounded-xl border border-stone-300 px-3 py-2 text-sm bg-white">
                    <option value="All">All Zones</option>
                    {ZONES.map((z) => <option key={z} value={z}>{z} Zone</option>)}
                  </select>
                </div>
                <textarea required rows={2} placeholder="Announcement message for employees..." value={newAnnouncement.message}
                  onChange={(e) => setNewAnnouncement({ ...newAnnouncement, message: e.target.value })}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm" />
                <button type="submit" className="px-5 py-2 rounded-xl bg-amber-600 text-white text-sm font-semibold hover:bg-amber-700">
                  Post Announcement
                </button>
              </form>

              <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-x-auto">
                <div className="p-4 border-b border-stone-100 font-semibold text-sm text-stone-800">
                  All Announcements
                </div>
                {announcements.length === 0 ? (
                  <p className="p-6 text-center text-sm text-stone-500">No announcements posted yet.</p>
                ) : (
                  <table className="w-full text-sm text-left">
                    <thead className="bg-stone-50 text-xs text-stone-600 uppercase">
                      <tr>
                        <th className="p-3">Priority</th>
                        <th className="p-3">Title & Message</th>
                        <th className="p-3">Zone</th>
                        <th className="p-3">Status</th>
                        <th className="p-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {announcements.map((a) => (
                        <tr key={a.id}>
                          <td className="p-3">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                              a.priority === 'Urgent'
                                ? 'bg-red-100 text-red-700'
                                : a.priority === 'Important'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-stone-100 text-stone-700'
                            }`}>
                              {a.priority}
                            </span>
                          </td>
                          <td className="p-3">
                            <div className="font-medium text-stone-900">{a.title}</div>
                            <div className="text-xs text-stone-500">{a.message}</div>
                          </td>
                          <td className="p-3 text-xs">{a.target_zone}</td>
                          <td className="p-3">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                              a.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-stone-100 text-stone-600'
                            }`}>
                              {a.is_active ? 'Visible' : 'Hidden'}
                            </span>
                          </td>
                          <td className="p-3 text-right space-x-2 whitespace-nowrap">
                            <button type="button" onClick={() => handleToggleAnnouncement(a)}
                              className="text-xs font-medium text-amber-700 hover:underline">
                              {a.is_active ? 'Hide' : 'Show'}
                            </button>
                            <button type="button" onClick={() => handleDeleteAnnouncement(a)}
                              className="text-xs font-medium text-red-600 hover:underline">Delete</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* DAILY REPORT BUILDER SECTION */}
          {section === 'report_builder' && (
            <div className="space-y-6">
              <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-stone-900">Daily Report Card & Field Editor</h3>
                  <p className="text-xs text-stone-500">
                    Add new cards, edit field labels, toggle required flags, or add custom fields to any card
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleResetReportConfig}
                    disabled={savingReportConfig}
                    className="px-3 py-2 rounded-xl border border-stone-300 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                  >
                    Reset Default
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveReportConfig}
                    disabled={savingReportConfig}
                    className="px-5 py-2 rounded-xl bg-stone-900 text-amber-200 text-xs font-semibold hover:bg-stone-800 disabled:opacity-50"
                  >
                    {savingReportConfig ? 'Saving...' : 'Save Report Layout'}
                  </button>
                </div>
              </div>

              <form onSubmit={handleAddReportCard} className="bg-white p-5 rounded-2xl border border-stone-200 shadow-sm space-y-3">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-amber-700">Add New Card</h4>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                  <input required placeholder="Card Title * (e.g. Counter Merchandising)" value={newCardDraft.title}
                    onChange={(e) => setNewCardDraft({ ...newCardDraft, title: e.target.value })}
                    className="sm:col-span-2 rounded-xl border border-stone-300 px-3 py-2 text-sm" />
                  <input placeholder="Card Subtitle (optional)" value={newCardDraft.subtitle}
                    onChange={(e) => setNewCardDraft({ ...newCardDraft, subtitle: e.target.value })}
                    className="sm:col-span-2 rounded-xl border border-stone-300 px-3 py-2 text-sm" />
                  <button type="submit" className="px-4 py-2 rounded-xl bg-amber-600 text-white text-sm font-semibold hover:bg-amber-700">
                    + Add Card
                  </button>
                </div>
              </form>

              <div className="space-y-4">
                {reportCards.map((card, cardIdx) => {
                  const fDraft = cardFieldDrafts[card.id] || { label: '', type: 'text', required: false, optionsText: '' };
                  return (
                    <div key={card.id} className="bg-white p-5 rounded-2xl border border-stone-200 shadow-sm space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3">
                        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
                          <span className="text-xs font-bold px-2 py-0.5 rounded bg-stone-900 text-amber-200">
                            0{cardIdx + 1}
                          </span>
                          <input
                            value={card.title}
                            onChange={(e) => updateReportCard(card.id, { title: e.target.value })}
                            className="font-bold text-sm text-stone-900 border border-stone-200 rounded-lg px-2.5 py-1"
                          />
                          <input
                            value={card.subtitle || ''}
                            placeholder="Subtitle"
                            onChange={(e) => updateReportCard(card.id, { subtitle: e.target.value })}
                            className="text-xs text-stone-600 border border-stone-200 rounded-lg px-2.5 py-1 flex-1 min-w-[160px]"
                          />
                        </div>
                        <div className="flex items-center gap-2 text-xs">
                          <button type="button" onClick={() => moveReportCard(cardIdx, -1)} disabled={cardIdx === 0}
                            className="px-2 py-1 rounded border border-stone-200 disabled:opacity-30">↑</button>
                          <button type="button" onClick={() => moveReportCard(cardIdx, 1)} disabled={cardIdx === reportCards.length - 1}
                            className="px-2 py-1 rounded border border-stone-200 disabled:opacity-30">↓</button>
                          {card.id !== 'shift_location' && (
                            <label className="flex items-center gap-1 text-stone-700 font-medium">
                              <input
                                type="checkbox"
                                checked={card.enabled !== false}
                                onChange={(e) => updateReportCard(card.id, { enabled: e.target.checked })}
                              />
                              Enabled
                            </label>
                          )}
                          {!card.is_core && (
                            <button type="button"
                              onClick={() => setReportCards((prev) => prev.filter((c) => c.id !== card.id))}
                              className="text-red-600 font-medium hover:underline ml-1">
                              Delete Card
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="space-y-2">
                        {card.fields.map((field) => (
                          <div key={field.key} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-stone-50 p-2.5 rounded-xl border border-stone-200/70 text-xs">
                            <input
                              value={field.label}
                              onChange={(e) => updateCardField(card.id, field.key, { label: e.target.value })}
                              className="sm:col-span-5 rounded-lg border border-stone-300 px-2.5 py-1.5 bg-white font-medium"
                            />
                            <span className="sm:col-span-2 text-stone-500 font-mono text-[11px]">
                              {field.type}{field.is_core ? ' · core' : ''}
                            </span>
                            <label className="sm:col-span-2 flex items-center gap-1.5 font-medium text-stone-700">
                              <input
                                type="checkbox"
                                checked={Boolean(field.required)}
                                onChange={(e) => updateCardField(card.id, field.key, { required: e.target.checked })}
                              />
                              Required
                            </label>
                            <label className="sm:col-span-2 flex items-center gap-1.5 font-medium text-stone-700">
                              <input
                                type="checkbox"
                                checked={field.enabled !== false}
                                onChange={(e) => updateCardField(card.id, field.key, { enabled: e.target.checked })}
                              />
                              Visible
                            </label>
                            <div className="sm:col-span-1 text-right">
                              {!field.is_core && (
                                <button type="button" onClick={() => removeCardField(card.id, field.key)}
                                  className="text-red-600 font-bold hover:underline">×</button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center pt-1">
                        <input
                          placeholder="New Field Label"
                          value={fDraft.label}
                          onChange={(e) => setCardFieldDrafts((prev) => ({ ...prev, [card.id]: { ...fDraft, label: e.target.value } }))}
                          className="sm:col-span-4 rounded-lg border border-stone-300 px-3 py-1.5 text-xs"
                        />
                        <select
                          value={fDraft.type}
                          onChange={(e) => setCardFieldDrafts((prev) => ({ ...prev, [card.id]: { ...fDraft, type: e.target.value } }))}
                          className="sm:col-span-2 rounded-lg border border-stone-300 px-2 py-1.5 text-xs bg-white"
                        >
                          <option value="text">Text</option>
                          <option value="textarea">Long Text</option>
                          <option value="number">Number</option>
                          <option value="select">Dropdown</option>
                          <option value="checkbox">Checkbox</option>
                        </select>
                        {fDraft.type === 'select' && (
                          <input
                            placeholder="Options (comma-separated)"
                            value={fDraft.optionsText}
                            onChange={(e) => setCardFieldDrafts((prev) => ({ ...prev, [card.id]: { ...fDraft, optionsText: e.target.value } }))}
                            className="sm:col-span-3 rounded-lg border border-stone-300 px-3 py-1.5 text-xs"
                          />
                        )}
                        <label className="sm:col-span-2 flex items-center gap-1.5 text-xs text-stone-700">
                          <input
                            type="checkbox"
                            checked={Boolean(fDraft.required)}
                            onChange={(e) => setCardFieldDrafts((prev) => ({ ...prev, [card.id]: { ...fDraft, required: e.target.checked } }))}
                          />
                          Required
                        </label>
                        <button
                          type="button"
                          onClick={() => handleAddFieldToCard(card.id)}
                          className="px-3 py-1.5 rounded-lg bg-stone-800 text-white text-xs font-medium hover:bg-stone-900"
                        >
                          + Add Field
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {/* VIEW ACTIVITY RESPONSES MODAL */}
      {viewingResponsesForm && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-5 space-y-3 shadow-lg max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-stone-100 pb-2">
              <h3 className="font-semibold text-base text-stone-900">
                Responses — {viewingResponsesForm.title}
              </h3>
              <button type="button" onClick={() => setViewingResponsesForm(null)} className="text-xs text-stone-500 hover:text-stone-900">
                Close
              </button>
            </div>
            {formResponses.length === 0 ? (
              <p className="p-6 text-center text-sm text-stone-500">No responses submitted yet.</p>
            ) : (
              <table className="w-full text-sm text-left">
                <thead className="bg-stone-50 text-xs text-stone-600 uppercase">
                  <tr>
                    <th className="p-2.5">Employee</th>
                    <th className="p-2.5">Outlet</th>
                    <th className="p-2.5">Answers</th>
                    <th className="p-2.5">Submitted</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {formResponses.map((r) => (
                    <tr key={r.id}>
                      <td className="p-2.5 font-medium">{r.fees?.full_name || r.fee_id}</td>
                      <td className="p-2.5 text-xs">{r.outlet_id || '-'}</td>
                      <td className="p-2.5 text-xs text-stone-700">
                        {Object.entries(r.responses || {}).map(([k, v]) => `${k}: ${v}`).join(' · ')}
                      </td>
                      <td className="p-2.5 text-xs text-stone-500">
                        {new Date(r.submitted_at).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* EDIT FEE MODAL */}
      {editingFee && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveFee} className="bg-white rounded-xl max-w-md w-full p-5 space-y-3 shadow-lg">
            <h3 className="font-semibold text-base text-slate-900">Edit Employee ({editingFee.fee_id})</h3>
            <input required placeholder="Full Name" value={editingFee.full_name}
              onChange={(e) => setEditingFee({ ...editingFee, full_name: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input placeholder="Phone" value={editingFee.contact || ''}
              onChange={(e) => setEditingFee({ ...editingFee, contact: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <input type="email" placeholder="Email" value={editingFee.email || ''}
              onChange={(e) => setEditingFee({ ...editingFee, email: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <div className="grid grid-cols-2 gap-2">
              <input required placeholder="City" value={editingFee.city}
                onChange={(e) => setEditingFee({ ...editingFee, city: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <select value={editingFee.zone}
                onChange={(e) => setEditingFee({ ...editingFee, zone: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                {ZONES.map((z) => <option key={z}>{z}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs font-medium text-slate-700">
                Monthly Target (₹)
                <input type="number" min="0" value={editingFee.monthly_target ?? 0}
                  onChange={(e) => {
                    const monthly = Number(e.target.value || 0);
                    setEditingFee({
                      ...editingFee,
                      monthly_target: e.target.value,
                      daily_target_default: monthly > 0 ? Math.round(monthly / 26) : 0
                    });
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-xs font-medium text-slate-700">
                Daily Target (auto /26)
                <input type="number" min="0" value={editingFee.daily_target_default ?? 0}
                  onChange={(e) => setEditingFee({ ...editingFee, daily_target_default: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select value={editingFee.role}
                onChange={(e) => setEditingFee({ ...editingFee, role: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                <option value="fee">FEE</option>
                <option value="manager">Admin</option>
              </select>
              <select value={editingFee.status}
                onChange={(e) => setEditingFee({ ...editingFee, status: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingFee(null)} className="px-3 py-1.5 text-sm text-slate-600">Cancel</button>
              <button type="submit" className="px-4 py-1.5 rounded-lg bg-blue-600 text-white text-sm font-semibold">Save</button>
            </div>
          </form>
        </div>
      )}

      {/* EDIT OUTLET LINK / STATUS MODAL */}
      {editingOutlet && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveOutlet} className="bg-white rounded-xl max-w-md w-full p-5 space-y-3 shadow-lg">
            <h3 className="font-semibold text-base text-slate-900">
              {editingOutlet.store_name} ({editingOutlet.outlet_id})
            </h3>
            <p className="text-xs text-slate-500">
              {editingOutlet.city} ({editingOutlet.zone})
            </p>
            <label className="block text-xs font-medium text-slate-700">
              Linked Employee (FEE)
              <select value={editingOutlet.assigned_fee_id || ''}
                onChange={(e) => setEditingOutlet({ ...editingOutlet, assigned_fee_id: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                <option value="">Unlinked</option>
                {activeFieldEmployees.map((f) => (
                  <option key={f.fee_id} value={f.fee_id}>{f.full_name} ({f.city})</option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Status
              <select value={editingOutlet.status}
                onChange={(e) => setEditingOutlet({ ...editingOutlet, status: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingOutlet(null)} className="px-3 py-1.5 text-sm text-slate-600">Cancel</button>
              <button type="submit" className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold">Save</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
