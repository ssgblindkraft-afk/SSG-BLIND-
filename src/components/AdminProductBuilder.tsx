import { useState } from 'react';
import {
  Check,
  Edit3,
  Layers,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { deleteCustomProduct, saveCustomProduct } from '../services/firestoreData';
import type {
  CustomProductDefinition,
  CustomProductField,
  CustomProductFieldOption,
  CustomProductFieldType,
} from '../types';
import { STARTER_CUSTOM_PRODUCTS as STARTER_TEMPLATES } from '../data/customProductTemplates';
import { formatCurrency } from '../utils/formatters';

interface AdminProductBuilderProps {
  token: string;
  products: CustomProductDefinition[];
  onProductsChange: (next: CustomProductDefinition[]) => void;
}

function createEmptyProduct(): CustomProductDefinition {
  const nowIso = new Date().toISOString();
  return {
    id: `cp-${Date.now().toString(36)}`,
    code: '',
    name: '',
    categoryLabel: 'Specialty Blinds',
    description: '',
    pricingModel: 'per_sqft',
    basePrice: 220,
    minChargeableSqFt: 12,
    minWidthIn: 6,
    maxWidthIn: 400,
    minHeightIn: 0,
    maxHeightIn: 400,
    allowHeightZero: false,
    gstRate: 18,
    moq: 1,
    active: true,
    fields: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

function createEmptyField(): CustomProductField {
  return {
    id: `fld_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    label: 'Custom Option',
    type: 'select',
    required: false,
    unitLabel: '',
    pricePerUnit: 0,
    options: [{ label: 'Standard', extraPrice: 0 }],
  };
}

export function AdminProductBuilder({
  token,
  products,
  onProductsChange,
}: AdminProductBuilderProps) {
  const [editing, setEditing] = useState<CustomProductDefinition | null>(null);
  const [isNewDraft, setIsNewDraft] = useState(false);
  const [saving, setSaving] = useState(false);
  const [installingId, setInstallingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [flashMsg, setFlashMsg] = useState('');

  function showFlash(msg: string) {
    setFlashMsg(msg);
    setTimeout(() => setFlashMsg(''), 2800);
  }

  async function handleInstallStarter(tpl: Omit<CustomProductDefinition, 'createdAt' | 'updatedAt'>) {
    setErrorMsg('');
    setInstallingId(tpl.id);
    try {
      const nowIso = new Date().toISOString();
      const saved = await saveCustomProduct(
        {
          ...tpl,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        token
      );
      const next = [...products.filter((p) => p.id !== saved.id), saved].sort((a, b) =>
        a.name.localeCompare(b.name)
      );
      onProductsChange(next);
      showFlash(`Added "${saved.name}" to customer catalogue.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add starter product.');
    } finally {
      setInstallingId(null);
    }
  }

  async function handleToggleActive(prod: CustomProductDefinition) {
    setErrorMsg('');
    try {
      const saved = await saveCustomProduct({ ...prod, active: !prod.active }, token);
      onProductsChange(products.map((p) => (p.id === saved.id ? saved : p)));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update product status.');
    }
  }

  async function handleDelete(productId: string) {
    setErrorMsg('');
    setDeletingId(productId);
    try {
      await deleteCustomProduct(productId, token);
      onProductsChange(products.filter((p) => p.id !== productId));
      setConfirmDeleteId(null);
      showFlash('Product removed.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete product.');
    } finally {
      setDeletingId(null);
    }
  }

  async function handleSaveForm(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    if (!editing.name.trim() || !editing.code.trim()) {
      setErrorMsg('Product name and code are required.');
      return;
    }
    setErrorMsg('');
    setSaving(true);
    try {
      const saved = await saveCustomProduct(editing, token);
      const exists = products.some((p) => p.id === saved.id);
      const next = exists
        ? products.map((p) => (p.id === saved.id ? saved : p))
        : [...products, saved];
      onProductsChange(next.sort((a, b) => a.name.localeCompare(b.name)));
      setEditing(null);
      showFlash(`Saved "${saved.name}" (${saved.fields.length} custom components).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save product.');
    } finally {
      setSaving(false);
    }
  }

  function updateField(idx: number, patch: Partial<CustomProductField>) {
    if (!editing) return;
    setEditing({
      ...editing,
      fields: editing.fields.map((f, i) => (i === idx ? { ...f, ...patch } : f)),
    });
  }

  function updateFieldOption(fieldIdx: number, optIdx: number, patch: Partial<CustomProductFieldOption>) {
    if (!editing) return;
    setEditing({
      ...editing,
      fields: editing.fields.map((f, i) => {
        if (i !== fieldIdx) return f;
        const opts = (f.options || []).map((o, j) => (j === optIdx ? { ...o, ...patch } : o));
        return { ...f, options: opts };
      }),
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#0F172A] tracking-tight">
            Dynamic Product &amp; Component Builder
          </h1>
          <p className="text-xs text-[#475569] mt-0.5">
            Create Curtain Tracks, Customized Blinds, Honeycomb Blinds, or any specialty line with custom size limits, GST %, and customer options.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setErrorMsg('');
            setIsNewDraft(true);
            setEditing(createEmptyProduct());
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer shadow-sm"
        >
          <Plus className="w-4 h-4" />
          <span>Create Custom Product</span>
        </button>
      </div>

      {flashMsg && (
        <div className="p-3 rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] text-xs font-semibold text-[#15803D] flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{flashMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs font-semibold text-[#B91C1C]">
          {errorMsg}
        </div>
      )}

      {/* 1-Click Starter Templates */}
      <div className="bg-white border border-[#E2E6ED] rounded-xl p-5 space-y-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#1D4ED8]" />
          <h2 className="text-sm font-bold text-[#0F172A]">1-Click Starter Products</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {STARTER_TEMPLATES.map((tpl) => {
            const installed = products.some((p) => p.id === tpl.id || p.code === tpl.code);
            const busy = installingId === tpl.id;
            return (
              <div
                key={tpl.id}
                className="p-3.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold text-[#1D4ED8] bg-[#EFF6FF] px-2 py-0.5 rounded border border-[#BFDBFE]">
                      {tpl.code}
                    </span>
                    <span className="text-[11px] font-semibold text-[#475569]">
                      {tpl.pricingModel === 'per_running_ft'
                        ? `₹${tpl.basePrice}/r.ft`
                        : `₹${tpl.basePrice}/sq.ft`} · {tpl.gstRate}% GST
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-[#0F172A] mt-1.5">{tpl.name}</h3>
                  <p className="text-[11px] text-[#475569] mt-0.5 line-clamp-2">{tpl.description}</p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleInstallStarter(tpl)}
                  className={`w-full py-1.5 text-xs font-bold rounded-lg border cursor-pointer ${
                    installed
                      ? 'bg-white text-[#15803D] border-[#BBF7D0] hover:bg-[#F0FDF4]'
                      : 'bg-[#0F172A] text-white border-[#0F172A] hover:bg-[#1E293B]'
                  }`}
                >
                  {busy
                    ? 'Adding...'
                    : installed
                      ? 'Reset / Re-Install Template'
                      : `+ Add ${tpl.name}`}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Configured Custom Products List */}
      {products.length === 0 ? (
        <div className="bg-white border border-[#E2E6ED] rounded-xl p-10 text-center">
          <Layers className="w-8 h-8 text-[#94A3B8] mx-auto mb-2" />
          <p className="text-sm font-bold text-[#0F172A]">No Custom Products Added Yet</p>
          <p className="text-xs text-[#64748B] mt-1">
            Use a 1-click starter above or click Create Custom Product to publish a new line to dealers.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {products.map((prod) => (
            <div
              key={prod.id}
              className={`bg-white border rounded-xl p-4 sm:p-5 space-y-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${
                prod.active ? 'border-[#CBD5E1]' : 'border-[#E2E8F0] opacity-70'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[#1D4ED8] bg-[#EFF6FF] px-2 py-0.5 rounded border border-[#BFDBFE]">
                      {prod.code}
                    </span>
                    <span className="text-[11px] font-semibold text-[#475569]">
                      {prod.categoryLabel}
                    </span>
                    <span
                      className={`px-2 py-0.5 text-[10px] font-bold rounded-full ${
                        prod.active
                          ? 'bg-[#DCFCE7] text-[#166534]'
                          : 'bg-[#F1F5F9] text-[#64748B]'
                      }`}
                    >
                      {prod.active ? 'Active' : 'Hidden'}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-[#0F172A] mt-1.5">{prod.name}</h3>
                  {prod.description && (
                    <p className="text-xs text-[#475569] mt-0.5">{prod.description}</p>
                  )}
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono text-sm font-bold text-[#0F172A]">
                    {formatCurrency(prod.basePrice)}
                  </div>
                  <div className="text-[11px] text-[#475569]">
                    {prod.pricingModel === 'per_running_ft'
                      ? 'per running ft'
                      : prod.pricingModel === 'per_unit'
                        ? 'per unit'
                        : 'per sq.ft'}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-[11px] bg-[#F8FAFC] p-2.5 rounded-lg border border-[#E2E8F0]">
                <div>
                  <span className="text-[#64748B] block">Width</span>
                  <strong className="font-mono text-[#0F172A]">
                    {prod.minWidthIn}" – {prod.maxWidthIn}"
                  </strong>
                </div>
                <div>
                  <span className="text-[#64748B] block">Height</span>
                  <strong className="font-mono text-[#0F172A]">
                    {prod.minHeightIn}" – {prod.maxHeightIn}"
                    {prod.allowHeightZero ? ' (0" ok)' : ''}
                  </strong>
                </div>
                <div>
                  <span className="text-[#64748B] block">GST / MOQ</span>
                  <strong className="font-mono text-[#0F172A]">
                    {prod.gstRate}% · MOQ {prod.moq}
                  </strong>
                </div>
              </div>

              {prod.fields.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {prod.fields.map((f) => (
                    <span
                      key={f.id}
                      className="px-2 py-0.5 text-[11px] bg-[#F1F5F9] text-[#334155] border border-[#CBD5E1] rounded font-medium"
                    >
                      {f.label} <span className="text-[#64748B]">({f.type})</span>
                    </span>
                  ))}
                </div>
              )}

              <div className="pt-2.5 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => void handleToggleActive(prod)}
                  className="px-2.5 py-1 text-xs font-semibold text-[#334155] bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#CBD5E1] rounded-md cursor-pointer"
                >
                  {prod.active ? 'Hide from Customers' : 'Activate'}
                </button>
                <div className="flex items-center gap-2">
                  {confirmDeleteId === prod.id ? (
                    <>
                      <button
                        type="button"
                        disabled={deletingId === prod.id}
                        onClick={() => void handleDelete(prod.id)}
                        className="px-2.5 py-1 text-xs font-bold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-md cursor-pointer"
                      >
                        {deletingId === prod.id ? 'Deleting...' : 'Confirm Delete'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-1 text-xs font-medium text-[#475569] border border-[#CBD5E1] rounded-md cursor-pointer"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setErrorMsg('');
                          setIsNewDraft(false);
                          setEditing(JSON.parse(JSON.stringify(prod)) as CustomProductDefinition);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] rounded-md cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(prod.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#B91C1C] hover:bg-[#FEF2F2] border border-[#FECACA] rounded-md cursor-pointer"
                        title="Delete Product"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Product Editor Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#11161D]/55 backdrop-blur-[2px]">
          <div className="w-full max-w-3xl bg-white border border-[#E2E6ED] rounded-xl shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E2E6ED] flex items-center justify-between gap-2 bg-[#F8FAFC]">
              <div>
                <h2 className="text-base font-bold text-[#0F172A]">
                  {isNewDraft ? 'Create Custom Product' : `Edit ${editing.name}`}
                </h2>
                <p className="text-xs text-[#475569]">
                  Configure size range (W: 6"–400", H: 0"–400"), base pricing, GST %, and component fields.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1.5 text-[#475569] hover:text-[#0F172A] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form id="custom-product-form" onSubmit={handleSaveForm} className="flex-1 overflow-y-auto p-5 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1">
                    Product Code *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={40}
                    value={editing.code}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''),
                      })
                    }
                    placeholder="CTRACK"
                    className="w-full px-3 py-2 text-sm font-mono uppercase bg-white border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-[#0F172A] mb-1">
                    Product Name *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={editing.name}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    placeholder="Curtain Track System"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1">
                    Category Label
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={editing.categoryLabel}
                    onChange={(e) => setEditing({ ...editing, categoryLabel: e.target.value })}
                    placeholder="Curtain Tracks / Honeycomb"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1">
                    Short Description
                  </label>
                  <input
                    type="text"
                    maxLength={400}
                    value={editing.description}
                    onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                    placeholder="Shown on dealer catalogue card"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="col-span-2 sm:col-span-2">
                  <label className="block text-xs font-bold text-[#0F172A] mb-1">
                    Pricing Model
                  </label>
                  <select
                    value={editing.pricingModel}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        pricingModel: e.target.value as CustomProductDefinition['pricingModel'],
                      })
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-[#CBD5E1] rounded-lg"
                  >
                    <option value="per_sqft">Per Sq.Ft (W × H)</option>
                    <option value="per_running_ft">Per Running Ft (Width)</option>
                    <option value="per_unit">Fixed Per Unit</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1">
                    Base RRP (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1000000}
                    step={0.5}
                    value={editing.basePrice}
                    onChange={(e) => setEditing({ ...editing, basePrice: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1">
                    GST Rate
                  </label>
                  <select
                    value={editing.gstRate}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        gstRate: Number(e.target.value) as 5 | 9 | 18,
                      })
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-[#CBD5E1] rounded-lg"
                  >
                    <option value={5}>5% GST</option>
                    <option value={9}>9% Cash</option>
                    <option value={18}>18% GST</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1">
                    MOQ
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={editing.moq}
                    onChange={(e) =>
                      setEditing({ ...editing, moq: Math.max(1, parseInt(e.target.value, 10) || 1) })
                    }
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1">
                    Min W (in)
                  </label>
                  <input
                    type="number"
                    min={6}
                    max={400}
                    value={editing.minWidthIn}
                    onChange={(e) =>
                      setEditing({ ...editing, minWidthIn: Math.max(6, Math.min(400, parseFloat(e.target.value) || 6)) })
                    }
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1">
                    Max W (in)
                  </label>
                  <input
                    type="number"
                    min={6}
                    max={400}
                    value={editing.maxWidthIn}
                    onChange={(e) =>
                      setEditing({ ...editing, maxWidthIn: Math.max(6, Math.min(400, parseFloat(e.target.value) || 400)) })
                    }
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1">
                    Min H (in)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={400}
                    value={editing.minHeightIn}
                    onChange={(e) =>
                      setEditing({ ...editing, minHeightIn: Math.max(0, Math.min(400, parseFloat(e.target.value) || 0)) })
                    }
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1">
                    Max H (in)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={400}
                    value={editing.maxHeightIn}
                    onChange={(e) =>
                      setEditing({ ...editing, maxHeightIn: Math.max(0, Math.min(400, parseFloat(e.target.value) || 400)) })
                    }
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1">
                    Min Bill Sq.Ft
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    value={editing.minChargeableSqFt}
                    onChange={(e) =>
                      setEditing({ ...editing, minChargeableSqFt: Math.max(0, parseFloat(e.target.value) || 0) })
                    }
                    className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-5 text-xs font-semibold text-[#0F172A]">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editing.allowHeightZero}
                    onChange={(e) => setEditing({ ...editing, allowHeightZero: e.target.checked })}
                  />
                  <span>Allow Height = 0&quot; (e.g. Curtain Tracks)</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editing.active}
                    onChange={(e) => setEditing({ ...editing, active: e.target.checked })}
                  />
                  <span>Visible in Dealer Catalogue</span>
                </label>
              </div>

              {/* Dynamic Component Fields */}
              <div className="pt-4 border-t border-[#E2E6ED] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[#0F172A]">
                      Component Fields ({editing.fields.length})
                    </h3>
                    <p className="text-[11px] text-[#475569]">
                      Add dropdowns with extra charges, number inputs (e.g. runners), toggles, photo uploads, or artwork links.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setEditing({ ...editing, fields: [...editing.fields, createEmptyField()] })
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#BFDBFE] rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Component Field</span>
                  </button>
                </div>

                {editing.fields.length === 0 ? (
                  <p className="text-xs text-[#64748B] italic">
                    No extra component fields configured yet.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {editing.fields.map((fld, fIdx) => (
                      <div
                        key={fld.id}
                        className="p-3.5 rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] space-y-3"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                          <div className="sm:col-span-5">
                            <label className="block text-[11px] font-bold text-[#334155] mb-1">
                              Field Label
                            </label>
                            <input
                              type="text"
                              value={fld.label}
                              onChange={(e) => updateField(fIdx, { label: e.target.value })}
                              className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-[#CBD5E1] rounded"
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <label className="block text-[11px] font-bold text-[#334155] mb-1">
                              Input Type
                            </label>
                            <select
                              value={fld.type}
                              onChange={(e) =>
                                updateField(fIdx, { type: e.target.value as CustomProductFieldType })
                              }
                              className="w-full px-2.5 py-1.5 text-xs font-semibold bg-white border border-[#CBD5E1] rounded"
                            >
                              <option value="select">Dropdown (Select)</option>
                              <option value="number">Number (+Price/Unit)</option>
                              <option value="toggle">Yes / No Toggle</option>
                              <option value="text">Text Instructions</option>
                              <option value="photo">Photo Attachment</option>
                              <option value="link">Reference URL Link</option>
                            </select>
                          </div>
                          {(fld.type === 'number' || fld.type === 'toggle') && (
                            <div className="sm:col-span-3">
                              <label className="block text-[11px] font-bold text-[#334155] mb-1">
                                {fld.type === 'number' ? 'Price per unit (₹)' : 'Toggle Add-on (₹)'}
                              </label>
                              <input
                                type="number"
                                min={0}
                                value={fld.pricePerUnit ?? 0}
                                onChange={(e) =>
                                  updateField(fIdx, { pricePerUnit: parseFloat(e.target.value) || 0 })
                                }
                                className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-[#CBD5E1] rounded"
                              />
                            </div>
                          )}
                          <div className="sm:col-span-1 flex justify-end">
                            <button
                              type="button"
                              onClick={() =>
                                setEditing({
                                  ...editing,
                                  fields: editing.fields.filter((_, i) => i !== fIdx),
                                })
                              }
                              className="p-1.5 text-[#B91C1C] hover:bg-[#FEF2F2] border border-[#FECACA] rounded cursor-pointer"
                              title="Remove field"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {fld.type === 'select' && (
                          <div className="space-y-1.5 pl-2 border-l-2 border-[#BFDBFE]">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[11px] font-bold text-[#334155]">
                                Dropdown Options &amp; Extra Price (₹)
                              </span>
                              <div className="flex items-center gap-2">
                                <select
                                  value={fld.priceMode || (fld.id === 'pelmet_option' && editing.pricingModel === 'per_sqft' ? 'per_sqft' : 'flat')}
                                  onChange={(e) =>
                                    updateField(fIdx, {
                                      priceMode: e.target.value as CustomProductField['priceMode'],
                                    })
                                  }
                                  className="px-2 py-0.5 text-[11px] font-semibold bg-white border border-[#CBD5E1] rounded"
                                  title="How option extra price is charged"
                                >
                                  <option value="flat">Charge: Flat (₹ per blind)</option>
                                  <option value="per_sqft">Charge: Per Sq.Ft (₹/sq.ft)</option>
                                  <option value="per_running_ft">Charge: Per Running Ft (₹/r.ft)</option>
                                </select>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateField(fIdx, {
                                      options: [...(fld.options || []), { label: 'Option', extraPrice: 0 }],
                                    })
                                  }
                                  className="text-[11px] font-bold text-[#1D4ED8] hover:underline cursor-pointer"
                                >
                                  + Add Option
                                </button>
                              </div>
                            </div>
                            {(fld.options || []).map((opt, oIdx) => (
                              <div key={oIdx} className="flex items-center gap-2">
                                <input
                                  type="text"
                                  value={opt.label}
                                  onChange={(e) =>
                                    updateFieldOption(fIdx, oIdx, { label: e.target.value })
                                  }
                                  placeholder="Option name"
                                  className="flex-1 px-2.5 py-1 text-xs bg-white border border-[#CBD5E1] rounded"
                                />
                                <input
                                  type="number"
                                  value={opt.extraPrice}
                                  onChange={(e) =>
                                    updateFieldOption(fIdx, oIdx, {
                                      extraPrice: parseFloat(e.target.value) || 0,
                                    })
                                  }
                                  placeholder="+₹"
                                  className="w-24 px-2 py-1 text-xs font-mono bg-white border border-[#CBD5E1] rounded text-right"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateField(fIdx, {
                                      options: (fld.options || []).filter((_, j) => j !== oIdx),
                                    })
                                  }
                                  className="p-1 text-[#64748B] hover:text-[#B91C1C] cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </form>

            <div className="px-5 py-3.5 border-t border-[#E2E6ED] bg-[#F8FAFC] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 text-xs font-semibold text-[#475569] hover:text-[#0F172A] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="custom-product-form"
                disabled={saving}
                className="px-5 py-2 text-xs font-bold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer shadow-sm"
              >
                {saving ? 'Saving...' : 'Save Product'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
