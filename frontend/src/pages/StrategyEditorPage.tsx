import { useEffect, useState } from 'react';
import { Upload, Check, X, ChevronRight, FlaskConical, FileCode2 } from 'lucide-react';
import { motion } from 'framer-motion';
import api from '../api/client';
import { useStrategyStore } from '../store/strategyStore';
import { ErrorBanner } from '../components/common/ErrorBanner';
import type { StrategyInfo, StrategyExplanation } from '../types';

export function StrategyEditorPage() {
  const { strategies, selectedId, explanation, setStrategies, selectStrategy, setExplanation } = useStrategyStore();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadStatus, setUploadStatus] = useState<'uploading' | 'success' | 'error' | null>(null);
  const [uploadMessage, setUploadMessage] = useState('');
  const [showStructureGuide, setShowStructureGuide] = useState(false);
  const [validationChecks, setValidationChecks] = useState<{ label: string; pass: boolean }[]>([]);

  useEffect(() => {
    api.get<StrategyInfo[]>('/strategies').then((res) => setStrategies(res.data))
      .catch(() => setError('Failed to load strategies. Is the backend running?'));
  }, [setStrategies]);

  const handleSelect = async (id: string) => {
    selectStrategy(id);
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<StrategyExplanation>(`/strategies/${id}/explain`);
      setExplanation(res.data);
    } catch {
      setError('Failed to load strategy explanation.');
    } finally {
      setLoading(false);
    }
  };

  const handleUpload = async () => {
    if (!uploadFile) return;
    setUploadStatus('uploading');
    setUploadMessage('');
    setValidationChecks([]);
    setError(null);

    try {
      const form = new FormData();
      form.append('file', uploadFile);
      const uploadRes = await api.post<{ id: string; message: string; validation?: { label: string; pass: boolean }[] }>(
        '/strategies/upload', form,
        { headers: { 'Content-Type': 'multipart/form-data' } },
      );

      const res = await api.get<StrategyInfo[]>('/strategies');
      setStrategies(res.data);

      const newId = uploadRes.data.id;
      try {
        const valRes = await api.post<{ valid: boolean; errors: string[] }>(`/strategies/${newId}/validate`);
        const checks: { label: string; pass: boolean }[] = [
          { label: 'File parsed as Python module', pass: true },
          { label: 'StrategyInterface subclass found', pass: true },
          { label: 'name() returns valid string', pass: !valRes.data.errors.some(e => e.includes('name()')) },
          { label: 'version() returns valid string', pass: !valRes.data.errors.some(e => e.includes('version()')) },
          { label: 'parameters() returns valid list', pass: !valRes.data.errors.some(e => e.includes('parameters()')) },
          { label: 'describe() has all required keys', pass: !valRes.data.errors.some(e => e.includes('describe()')) },
          { label: 'required_features() returns valid list', pass: !valRes.data.errors.some(e => e.includes('required_features()')) },
          { label: 'generate_signals() implemented', pass: !valRes.data.errors.some(e => e.includes('generate_signals()')) },
        ];
        setValidationChecks(checks);

        if (valRes.data.valid) {
          setUploadStatus('success');
          setUploadMessage(`"${newId}" loaded and validated successfully`);
        } else {
          setUploadStatus('error');
          setUploadMessage(`Loaded with warnings: ${valRes.data.errors.join(', ')}`);
        }
      } catch {
        setValidationChecks([
          { label: 'File parsed as Python module', pass: true },
          { label: 'StrategyInterface subclass found', pass: true },
        ]);
        setUploadStatus('success');
        setUploadMessage(`"${newId}" uploaded successfully`);
      }

      setUploadFile(null);
      const input = document.getElementById('strategy-upload') as HTMLInputElement;
      if (input) input.value = '';
      handleSelect(newId);
    } catch (err: unknown) {
      let msg = 'Upload failed';
      if (err && typeof err === 'object' && 'response' in err) {
        const resp = (err as { response?: { data?: { detail?: string } } }).response;
        msg = resp?.data?.detail || msg;
      } else if (err instanceof Error) {
        msg = err.message;
      }

      setValidationChecks([
        { label: 'File parsed as Python module', pass: !msg.includes('could not be loaded') },
        { label: 'StrategyInterface subclass found', pass: !msg.includes('no valid StrategyInterface') && !msg.includes('subclass') },
      ]);

      setError(msg);
      setUploadStatus('error');
      setUploadMessage(msg);
    }
  };

  return (
    <div className="space-y-6">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
        <h1 className="text-2xl font-bold font-['Fira_Code'] text-gradient-green">Finalize & Confirm Strategy</h1>
        <p className="text-sm text-gray-500 mt-2">
          Configure final parameters before testing. Upload Python strategy files.
        </p>
      </motion.div>

      {/* Notification Banners */}
      {uploadStatus === 'success' && uploadMessage && (
        <div
          className="rounded-lg px-4 py-3 flex items-center gap-3 animate-[fadeIn_0.3s_ease-out]"
          style={{
            background: 'rgba(34, 197, 94, 0.08)',
            border: '1px solid rgba(34, 197, 94, 0.2)',
            boxShadow: '0 0 20px rgba(34, 197, 94, 0.1)',
          }}
        >
          <Check className="w-4 h-4" style={{ color: '#22C55E' }} />
          <span className="text-sm font-medium" style={{ color: '#22C55E' }}>{uploadMessage}</span>
          <button onClick={() => { setUploadStatus(null); setUploadMessage(''); setValidationChecks([]); }} className="ml-auto text-gray-500 hover:text-white transition-colors cursor-pointer text-xs">
            Dismiss
          </button>
        </div>
      )}

      {uploadStatus === 'error' && uploadMessage && (
        <div
          className="rounded-lg px-4 py-3 flex items-center gap-3 animate-[fadeIn_0.3s_ease-out]"
          style={{
            background: 'rgba(239, 68, 68, 0.08)',
            border: '1px solid rgba(239, 68, 68, 0.2)',
            boxShadow: '0 0 20px rgba(239, 68, 68, 0.1)',
          }}
        >
          <X className="w-4 h-4" style={{ color: '#EF4444' }} />
          <span className="text-sm font-medium" style={{ color: '#EF4444' }}>{uploadMessage}</span>
          <button onClick={() => { setUploadStatus(null); setUploadMessage(''); setValidationChecks([]); }} className="ml-auto text-gray-500 hover:text-white transition-colors cursor-pointer text-xs">
            Dismiss
          </button>
        </div>
      )}

      {/* Validation Checks */}
      {validationChecks.length > 0 && (
        <div className="glass rounded-lg px-4 py-3 animate-[fadeIn_0.3s_ease-out]">
          <div className="text-[10px] text-gray-500 uppercase tracking-[0.15em] mb-2 font-['Fira_Code']">Validation Results</div>
          <div className="grid grid-cols-2 gap-1">
            {validationChecks.map((check, idx) => (
              <div key={idx} className="flex items-center gap-2 text-sm py-0.5">
                {check.pass
                  ? <Check className="w-3.5 h-3.5" style={{ color: '#22C55E' }} />
                  : <X className="w-3.5 h-3.5" style={{ color: '#EF4444' }} />
                }
                <span className={check.pass ? 'text-gray-300' : 'text-red-300'}>{check.label}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      <div className="grid grid-cols-3 gap-6">
        {/* Strategy List */}
        <div className="col-span-1 space-y-4">
          <h3 className="text-[10px] font-semibold text-gray-500 uppercase tracking-[0.15em] font-['Fira_Code']">Available Strategies</h3>
          <div className="space-y-2">
            {strategies.map((s) => (
              <button
                key={s.id}
                onClick={() => handleSelect(s.id)}
                className="w-full text-left px-4 py-3 rounded-lg transition-all duration-200 cursor-pointer group"
                style={
                  selectedId === s.id
                    ? {
                        background: 'rgba(34, 197, 94, 0.08)',
                        border: '1px solid rgba(34, 197, 94, 0.25)',
                        boxShadow: '0 0 15px rgba(34, 197, 94, 0.1)',
                      }
                    : {
                        background: 'rgba(255, 255, 255, 0.03)',
                        border: '1px solid rgba(255, 255, 255, 0.06)',
                      }
                }
              >
                <div className={`font-medium font-['Fira_Code'] text-sm ${selectedId === s.id ? 'text-white' : 'text-gray-400'}`}>
                  {s.name}
                </div>
                <div className="text-xs text-gray-600 mt-0.5">
                  v{s.version} &middot; {s.required_features.length === 1 && s.required_features[0] === '*' ? '772 features' : `${s.required_features.length} features`}
                </div>
              </button>
            ))}
          </div>

          {/* Upload Section */}
          <div className="glass rounded-lg p-4">
            <div className="flex items-center gap-3">
              <input
                id="strategy-upload"
                type="file"
                accept=".py"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    setUploadFile(file);
                    setUploadStatus(null);
                    setUploadMessage('');
                    setValidationChecks([]);
                  }
                }}
              />
              <button
                onClick={() => document.getElementById('strategy-upload')?.click()}
                className="px-4 py-2 rounded-lg text-sm text-gray-300 transition-all cursor-pointer flex items-center gap-2"
                style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.08)' }}
              >
                <Upload className="w-3.5 h-3.5" />
                Choose .py File
              </button>
              {uploadFile && <span className="text-xs text-gray-500 truncate max-w-[140px]">{uploadFile.name}</span>}
            </div>

            {uploadFile && (
              <button
                onClick={handleUpload}
                disabled={uploadStatus === 'uploading'}
                className="mt-3 w-full px-4 py-2.5 rounded-lg text-sm font-medium transition-all cursor-pointer"
                style={
                  uploadStatus === 'uploading'
                    ? { background: 'rgba(255,255,255,0.05)', color: 'rgba(255,255,255,0.3)' }
                    : { background: 'linear-gradient(135deg, #22C55E, #06B6D4)', color: '#020617', boxShadow: '0 0 15px rgba(34,197,94,0.2)' }
                }
              >
                {uploadStatus === 'uploading' ? 'Uploading & Validating...' : 'Upload Strategy'}
              </button>
            )}

            {/* Structure Guide */}
            <div className="mt-4">
              <button
                onClick={() => setShowStructureGuide(!showStructureGuide)}
                className="flex items-center gap-2 text-white text-sm font-medium cursor-pointer hover:text-gray-300 transition-colors"
              >
                <ChevronRight className={`w-3 h-3 text-gray-500 transition-transform ${showStructureGuide ? 'rotate-90' : ''}`} />
                <FileCode2 className="w-3.5 h-3.5 text-gray-500" />
                Accepted File Structure
              </button>

              {showStructureGuide && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  className="mt-3 space-y-2 text-xs"
                >
                  <p className="text-gray-500">
                    Your <code className="text-gray-300 px-1 rounded" style={{ background: 'rgba(255,255,255,0.06)' }}>.py</code> file must subclass{' '}
                    <code className="text-gray-300 px-1 rounded" style={{ background: 'rgba(255,255,255,0.06)' }}>StrategyInterface</code>:
                  </p>

                  <div className="space-y-1 ml-2">
                    {[
                      { method: 'name()', desc: 'Return a human-readable strategy name (str)' },
                      { method: 'version()', desc: 'Return a version string (e.g. "1.0.0")' },
                      { method: 'parameters()', desc: 'Return list of StrategyParameter objects' },
                      { method: 'describe()', desc: 'Return dict with required keys' },
                      { method: 'required_features()', desc: 'Return list of feature names' },
                      { method: 'generate_signals(df)', desc: 'Return list of Signal objects' },
                    ].map((item) => (
                      <div key={item.method} className="flex items-start gap-2 py-1">
                        <Check className="w-3 h-3 mt-0.5" style={{ color: '#22C55E' }} />
                        <div>
                          <code className="text-gray-200 px-1 rounded" style={{ background: 'rgba(255,255,255,0.06)' }}>{item.method}</code>
                          <span className="text-gray-600 ml-2">{item.desc}</span>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="rounded p-3 mt-2" style={{ background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.04)' }}>
                    <code className="text-xs" style={{ color: '#22C55E' }}>from backend.core.strategy_interface import Signal, StrategyInterface, StrategyParameter</code>
                  </div>
                </motion.div>
              )}
            </div>
          </div>
        </div>

        {/* Explanation Panel */}
        <div className="col-span-2">
          {loading && (
            <div className="space-y-4">
              <div className="skeleton h-8 w-48 rounded-lg" />
              <div className="skeleton h-24 rounded-lg" />
              <div className="skeleton h-32 rounded-lg" />
            </div>
          )}
          {!loading && !explanation && (
            <div className="flex flex-col items-center justify-center h-64 text-gray-600">
              <FlaskConical className="w-10 h-10 mb-3 opacity-30" />
              <p className="text-sm">Select a strategy to see its explanation</p>
            </div>
          )}
          {!loading && explanation && (
            <motion.div
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              className="space-y-4"
            >
              <div>
                <h3 className="text-lg font-semibold text-white font-['Fira_Code']">{explanation.name}</h3>
                <p className="text-gray-400 mt-1 text-sm">{explanation.summary}</p>
              </div>

              <div className="glass rounded-lg p-4 space-y-3">
                <h4 className="text-[10px] font-semibold text-gray-500 uppercase tracking-[0.15em] font-['Fira_Code']">Technical Details</h4>
                <p className="text-gray-300 text-sm">{explanation.technical}</p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg p-3" style={{ background: 'rgba(34,197,94,0.05)', border: '1px solid rgba(34,197,94,0.15)' }}>
                  <h4 className="text-xs font-medium uppercase mb-1 font-['Fira_Code']" style={{ color: '#22C55E' }}>Entry Long</h4>
                  <p className="text-gray-300 text-sm">{explanation.entry_long}</p>
                </div>
                <div className="rounded-lg p-3" style={{ background: 'rgba(239,68,68,0.05)', border: '1px solid rgba(239,68,68,0.15)' }}>
                  <h4 className="text-xs font-medium uppercase mb-1 font-['Fira_Code']" style={{ color: '#EF4444' }}>Entry Short</h4>
                  <p className="text-gray-300 text-sm">{explanation.entry_short}</p>
                </div>
                <div className="rounded-lg p-3" style={{ background: 'rgba(34,197,94,0.03)', border: '1px solid rgba(34,197,94,0.1)' }}>
                  <h4 className="text-xs font-medium uppercase mb-1 font-['Fira_Code']" style={{ color: '#22C55E', opacity: 0.7 }}>Exit Long</h4>
                  <p className="text-gray-300 text-sm">{explanation.exit_long}</p>
                </div>
                <div className="rounded-lg p-3" style={{ background: 'rgba(239,68,68,0.03)', border: '1px solid rgba(239,68,68,0.1)' }}>
                  <h4 className="text-xs font-medium uppercase mb-1 font-['Fira_Code']" style={{ color: '#EF4444', opacity: 0.7 }}>Exit Short</h4>
                  <p className="text-gray-300 text-sm">{explanation.exit_short}</p>
                </div>
              </div>

              <div className="glass rounded-lg p-4" style={{ borderLeft: '3px solid #F59E0B' }}>
                <h4 className="text-[10px] font-semibold uppercase tracking-[0.15em] mb-1 font-['Fira_Code']" style={{ color: '#F59E0B' }}>Risk Management</h4>
                <p className="text-gray-300 text-sm">{explanation.risk_management}</p>
              </div>

              {/* Parameters */}
              {strategies.find((s) => s.id === selectedId)?.parameters.map((p) => (
                <div key={p.name} className="flex items-center gap-4 glass rounded-lg p-3">
                  <label className="text-sm text-gray-400 w-40 font-['Fira_Code']">{p.name}</label>
                  <input
                    type={p.type === 'bool' ? 'checkbox' : 'number'}
                    defaultValue={p.default as string}
                    min={p.min_val ?? undefined}
                    max={p.max_val ?? undefined}
                    className="px-3 py-1.5 rounded-lg text-white text-sm w-24 font-['Fira_Code']"
                    style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.08)' }}
                  />
                  <span className="text-xs text-gray-600">{p.description}</span>
                </div>
              ))}

              {/* Proceed to Backtest CTA */}
              <div
                className="rounded-xl p-5 mt-4"
                style={{
                  background: 'rgba(34, 197, 94, 0.04)',
                  border: '1px solid rgba(34, 197, 94, 0.15)',
                  boxShadow: '0 0 20px rgba(34, 197, 94, 0.05)',
                }}
              >
                <button
                  className="w-full px-6 py-3.5 rounded-lg font-medium font-['Fira_Code'] cursor-pointer transition-all duration-200"
                  style={{
                    background: 'linear-gradient(135deg, #22C55E, #06B6D4)',
                    color: '#020617',
                    boxShadow: '0 0 25px rgba(34, 197, 94, 0.3)',
                    animation: 'pulse-glow 3s ease-in-out infinite',
                  }}
                >
                  Proceed to Backtest
                </button>
              </div>
            </motion.div>
          )}
        </div>
      </div>
    </div>
  );
}
