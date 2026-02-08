
import React, { useState, useMemo } from 'react';
import { Quotation, GroupedQuotation, MaturityInfo } from './types';
import { parseQuotations, parseMaturityDates } from './services/geminiService';
import { VisualCard } from './components/VisualCard';

const App: React.FC = () => {
  const [inputText, setInputText] = useState('');
  const [maturityInput, setMaturityInput] = useState('');
  const [isParsing, setIsParsing] = useState(false);
  const [recognizedQuotes, setRecognizedQuotes] = useState<Partial<Quotation>[]>([]);
  const [allQuotes, setAllQuotes] = useState<Quotation[]>([]);
  const [maturities, setMaturities] = useState<MaturityInfo[]>([]);
  
  const [searchTerm, setSearchTerm] = useState('');
  const [filterTenor, setFilterTenor] = useState('ALL');
  const [filterRating, setFilterRating] = useState('ALL');
  const [sortOrder, setSortOrder] = useState<'ASC' | 'DESC'>('DESC');

  const [activeTab, setActiveTab] = useState<'VISUAL' | 'TEXT'>('VISUAL');
  const [copyFeedback, setCopyFeedback] = useState(false);

  const getNextWeekday = () => {
    const today = new Date();
    const day = today.getDay();
    let add = 1;
    if (day === 5) add = 3; 
    else if (day === 6) add = 2; 
    const next = new Date(today.getTime() + add * 24 * 60 * 60 * 1000);
    return '周' + ['日','一','二','三','四','五','六'][next.getDay()];
  };

  const [valueWeekday, setValueWeekday] = useState(getNextWeekday());

  const handleSyncMaturity = async () => {
    if (!maturityInput.trim()) return;
    try {
      const results = await parseMaturityDates(maturityInput);
      setMaturities(results);
      setAllQuotes(prev => prev.map(q => {
        const mat = results.find(m => m.tenor === q.tenor);
        return mat ? { ...q, maturityDate: mat.date, maturityWeekday: mat.weekday } : q;
      }));
    } catch (e: any) { 
      console.error("同步失败:", e);
      alert(`日期同步出错: ${e.message || '未知错误'}\n请检查 API Key 配置。`); 
    }
  };

  const handleParse = async () => {
    if (!inputText.trim()) return;
    setIsParsing(true);
    try {
      const results = await parseQuotations(inputText, valueWeekday);
      if (!results || results.length === 0) {
        alert('解析成功但未发现报价项，请尝试更清晰的格式。');
      } else {
        setRecognizedQuotes(results);
      }
    } catch (error: any) { 
      console.error("识别失败:", error);
      alert(`识别失败: ${error.message || '无法调用 AI 服务'}\n\n可能原因：\n1. Vercel 环境变量 API_KEY 未设置或未重新部署\n2. 网络连接 Google 服务受阻\n3. API Key 无权限或配额超限`); 
    } 
    finally { setIsParsing(false); }
  };

  const handleConfirmAdd = () => {
    const updatedQuotes = [...allQuotes];
    
    recognizedQuotes.forEach(newPart => {
      if (!newPart.bankName || !newPart.yieldRate) return;
      
      const mat = maturities.find(m => m.tenor === newPart.tenor);
      const cleanRateStr = newPart.yieldRate.toString().replace(/[^\d.]/g, '');
      const newRateVal = parseFloat(cleanRateStr);
      
      if (isNaN(newRateVal)) return;

      const existingIdx = updatedQuotes.findIndex(q => 
        q.bankName === newPart.bankName && q.tenor === newPart.tenor
      );

      let finalYield = `${newRateVal.toFixed(2)}%`;

      if (existingIdx > -1) {
        const oldRateVal = parseFloat(updatedQuotes[existingIdx].yieldRate.replace(/[^\d.]/g, ''));
        if (!isNaN(oldRateVal)) {
          if (newRateVal > oldRateVal) finalYield += '↑';
          else if (newRateVal < oldRateVal) finalYield += '↓';
        }
        
        updatedQuotes[existingIdx] = {
          ...updatedQuotes[existingIdx],
          ...newPart,
          yieldRate: finalYield,
          maturityDate: mat?.date || updatedQuotes[existingIdx].maturityDate,
          maturityWeekday: mat?.weekday || updatedQuotes[existingIdx].maturityWeekday,
        } as Quotation;
      } else {
        updatedQuotes.push({
          ...newPart,
          id: Math.random().toString(36).substr(2, 9),
          yieldRate: finalYield,
          maturityDate: mat?.date || '未同步',
          maturityWeekday: mat?.weekday || '未知',
          remarks: newPart.remarks || '',
          volume: newPart.volume || '',
          weekday: newPart.weekday || valueWeekday,
        } as Quotation);
      }
    });

    setAllQuotes(updatedQuotes);
    setRecognizedQuotes([]);
    setInputText('');
  };

  const handleUpdateQuote = (id: string, field: keyof Quotation, value: string) => {
    setAllQuotes(prev => prev.map(q => q.id === id ? { ...q, [field]: value } : q));
  };

  const handleDeleteQuote = (id: string) => {
    setAllQuotes(prev => prev.filter(q => q.id !== id));
  };

  const filteredQuotes = useMemo(() => {
    let result = [...allQuotes];
    if (searchTerm) result = result.filter(q => q.bankName.includes(searchTerm));
    if (filterTenor !== 'ALL') result = result.filter(q => q.tenor === filterTenor);
    if (filterRating !== 'ALL') result = result.filter(q => q.rating === filterRating);

    result.sort((a, b) => {
      const valA = parseFloat(a.yieldRate.replace(/[^\d.]/g, '')) || 0;
      const valB = parseFloat(b.yieldRate.replace(/[^\d.]/g, '')) || 0;
      return sortOrder === 'ASC' ? valA - valB : valB - valA;
    });
    return result;
  }, [allQuotes, searchTerm, filterTenor, filterRating, sortOrder]);

  const groupedQuotes = useMemo(() => {
    const groups: Record<string, GroupedQuotation> = {};
    const tenorOrder = ['1M', '3M', '6M', '9M', '1Y'];
    filteredQuotes.forEach(q => {
      if (!groups[q.tenor]) {
        groups[q.tenor] = { tenor: q.tenor, maturityDate: q.maturityDate, maturityWeekday: q.maturityWeekday, items: [] };
      }
      groups[q.tenor].items.push(q);
    });
    return tenorOrder.map(t => groups[t]).filter(Boolean);
  }, [filteredQuotes]);

  const exportText = useMemo(() => {
    return groupedQuotes.map(g => {
      const header = `(${g.tenor} 到期日 ${g.maturityDate} ${g.maturityWeekday})`;
      const rows = g.items.map(i => {
        const vol = i.volume ? `${i.volume} +` : '';
        return `${i.bankName}\t${i.rating}\t${i.weekday}\t${i.tenor}\t${i.yieldRate} ${vol} ${i.remarks}`.trim();
      }).join('\n');
      return `${header}\n${rows}`;
    }).join('\n\n');
  }, [groupedQuotes]);

  const handleCopy = () => {
    navigator.clipboard.writeText(exportText);
    setCopyFeedback(true);
    setTimeout(() => setCopyFeedback(false), 2000);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200 px-8 py-4 flex justify-between items-center sticky top-0 z-50 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="bg-indigo-600 text-white p-2 rounded-xl font-bold text-xl">NCD.AI</div>
          <h1 className="text-lg font-bold text-slate-800">专业报价管理系统</h1>
        </div>
        <div className="flex gap-3">
          <div className="flex items-center gap-2 bg-slate-100 px-3 py-1.5 rounded-lg border border-slate-200">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">默认起息:</span>
            <input value={valueWeekday} onChange={e => setValueWeekday(e.target.value)} className="bg-transparent w-8 text-indigo-600 font-bold border-none outline-none text-sm text-center" />
          </div>
          <button onClick={handleCopy} className={`px-6 py-2 rounded-xl text-sm font-bold shadow-lg transition-all ${copyFeedback ? 'bg-emerald-500 text-white' : 'bg-slate-900 text-white hover:bg-slate-800'}`}>
            {copyFeedback ? '复制成功' : '复制报价文本'}
          </button>
        </div>
      </header>

      <main className="max-w-[1600px] mx-auto p-8 grid grid-cols-12 gap-8 w-full">
        <div className="col-span-12 lg:col-span-4 space-y-6">
          <section className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm">
            <h2 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-orange-400"></span> 1. 同步到期日基准
            </h2>
            <textarea 
              value={maturityInput} 
              onChange={e => setMaturityInput(e.target.value)} 
              className="w-full h-24 p-4 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-mono outline-none focus:border-orange-200 transition-all resize-none" 
              placeholder="粘贴包含 '(1M 到期日 2025/10/16 周四)' 的文本..."
            ></textarea>
            <button onClick={handleSyncMaturity} className="w-full mt-2 py-3 bg-orange-50 text-orange-600 rounded-xl text-xs font-bold hover:bg-orange-100 active:scale-[0.98] transition-all">同步日期基准</button>
          </section>

          <section className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm">
             <h2 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-4 flex items-center gap-2">
               <span className="w-2 h-2 rounded-full bg-indigo-500"></span> 2. 解析最新报价
             </h2>
             <textarea 
               value={inputText} 
               onChange={e => setInputText(e.target.value)} 
               className="w-full h-48 p-4 bg-slate-50 border border-slate-200 rounded-2xl text-sm outline-none focus:border-indigo-200 transition-all resize-none" 
               placeholder="支持各种格式，如:&#10;兴业银行 AAA 周一 6M 1.62%&#10;工行 1y 1.65&#10;杭州银行 AAA 6M 1.68 50e"
             ></textarea>
             <button 
               disabled={isParsing} 
               onClick={handleParse} 
               className="w-full mt-4 py-4 bg-indigo-600 text-white rounded-2xl font-bold shadow-xl hover:bg-indigo-700 active:scale-[0.98] transition-all disabled:opacity-50"
             >
               {isParsing ? 'AI 正在解析...' : '解析并增量更新'}
             </button>
          </section>

          {recognizedQuotes.length > 0 && (
            <div className="bg-slate-900 p-6 rounded-3xl shadow-2xl animate-in slide-in-from-bottom-4">
              <h3 className="text-xs font-bold text-slate-400 mb-4 uppercase tracking-widest">解析结果预览 ({recognizedQuotes.length})</h3>
              <div className="space-y-3 max-h-[350px] overflow-y-auto pr-2 custom-scrollbar text-white">
                {recognizedQuotes.map((q, i) => (
                  <div key={i} className="bg-slate-800 p-3 rounded-xl border border-slate-700 flex flex-col gap-1">
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-sm truncate">{q.bankName}</span>
                      <span className="text-indigo-400 font-bold text-sm">{q.yieldRate}%</span>
                    </div>
                    <div className="flex justify-between text-[10px] text-slate-500">
                      <span>{q.tenor} | {q.rating}</span>
                      <span className="bg-slate-700 px-1 rounded">{q.category}</span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex gap-2 mt-6">
                <button onClick={() => setRecognizedQuotes([])} className="flex-1 py-4 bg-slate-800 text-slate-400 rounded-2xl font-bold hover:bg-slate-700">取消</button>
                <button onClick={handleConfirmAdd} className="flex-[2] py-4 bg-emerald-500 text-white rounded-2xl font-bold hover:bg-emerald-400 shadow-lg shadow-emerald-900/20">确认入库</button>
              </div>
            </div>
          )}
        </div>

        <div className="col-span-12 lg:col-span-8 space-y-4">
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm flex flex-col gap-6 min-h-[750px]">
            <div className="flex flex-col md:flex-row justify-between items-center gap-4 border-b border-slate-100 pb-4">
               <div className="flex bg-slate-100 p-1 rounded-xl">
                 <button onClick={() => setActiveTab('VISUAL')} className={`px-6 py-2 rounded-lg text-xs font-bold transition-all ${activeTab === 'VISUAL' ? 'bg-white shadow text-slate-900' : 'text-slate-400'}`}>可视化看板</button>
                 <button onClick={() => setActiveTab('TEXT')} className={`px-6 py-2 rounded-lg text-xs font-bold transition-all ${activeTab === 'TEXT' ? 'bg-white shadow text-slate-900' : 'text-slate-400'}`}>原始列表</button>
               </div>
               
               <div className="flex flex-wrap gap-2 items-center">
                 <div className="relative">
                   <input 
                    placeholder="过滤银行..." 
                    value={searchTerm} 
                    onChange={e => setSearchTerm(e.target.value)} 
                    className="pl-8 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:ring-1 focus:ring-indigo-500 w-40 transition-all" 
                   />
                   <svg className="w-3 h-3 text-slate-400 absolute left-3 top-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" strokeWidth="2" strokeLinecap="round" /></svg>
                 </div>
                 <select value={filterTenor} onChange={e => setFilterTenor(e.target.value)} className="bg-slate-50 border border-slate-200 px-3 py-2 rounded-xl text-xs outline-none hover:bg-white transition-colors">
                    <option value="ALL">全部期限</option>
                    <option value="1M">1M</option><option value="3M">3M</option><option value="6M">6M</option><option value="9M">9M</option><option value="1Y">1Y</option>
                 </select>
                 <button onClick={() => setSortOrder(o => o === 'ASC' ? 'DESC' : 'ASC')} className="p-2 bg-slate-50 border border-slate-200 rounded-xl hover:bg-slate-100 transition-colors flex items-center gap-2 text-xs text-slate-500">
                    {sortOrder === 'ASC' ? '低到高' : '高到低'}
                    <svg className={`w-3 h-3 transition-transform ${sortOrder === 'ASC' ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M19 9l-7 7-7-7" strokeWidth="2" strokeLinecap="round" /></svg>
                 </button>
               </div>
            </div>

            {activeTab === 'VISUAL' ? (
              <VisualCard groupedQuotes={groupedQuotes} />
            ) : (
              <div className="bg-slate-50 p-6 rounded-2xl border border-slate-100 flex-1 flex flex-col">
                <div className="flex justify-between items-center mb-6">
                  <h3 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center gap-2">
                    <span className="w-1.5 h-1.5 bg-indigo-500 rounded-full"></span> 报价明细预览
                  </h3>
                  <button onClick={() => {if(confirm('确定要清空所有报价吗？')) setAllQuotes([])}} className="text-[10px] font-bold text-red-400 hover:text-red-600 uppercase hover:bg-red-50 px-2 py-1 rounded transition-colors">清空总表</button>
                </div>
                <div className="space-y-8 flex-1 overflow-y-auto custom-scrollbar pr-2">
                  {groupedQuotes.map((group, idx) => (
                    <div key={idx} className="font-mono text-sm">
                      <div className="text-indigo-600 font-bold mb-4 flex items-center bg-indigo-50/50 p-2 rounded-xl">
                        <span className="bg-white shadow-sm px-3 py-1 rounded-lg">({group.tenor} 到期日 {group.maturityDate} {group.maturityWeekday})</span>
                        <div className="h-px bg-indigo-100 flex-1 ml-4 opacity-50"></div>
                      </div>
                      <div className="space-y-2">
                        {group.items.map(item => (
                          <div key={item.id} className="flex flex-wrap gap-2 items-center group py-2 hover:bg-white rounded-xl px-4 transition-all hover:shadow-sm border border-transparent hover:border-slate-100">
                            <input 
                              className="w-32 font-bold bg-transparent border-none focus:bg-slate-100 focus:px-1 rounded outline-none p-0 text-slate-900 transition-all" 
                              value={item.bankName} 
                              onChange={e => handleUpdateQuote(item.id, 'bankName', e.target.value)} 
                            />
                            <div className="flex items-center gap-1 w-20">
                              <span className="text-[10px] text-slate-300 font-bold">R:</span>
                              <input className="w-full text-slate-500 text-xs bg-transparent outline-none focus:bg-slate-100 rounded" value={item.rating} onChange={e => handleUpdateQuote(item.id, 'rating', e.target.value)} />
                            </div>
                            <div className="flex items-center gap-1 w-16">
                              <span className="text-[10px] text-slate-300 font-bold">W:</span>
                              <input className="w-full text-slate-500 text-xs bg-transparent outline-none focus:bg-slate-100 rounded" value={item.weekday} onChange={e => handleUpdateQuote(item.id, 'weekday', e.target.value)} />
                            </div>
                            <input 
                              className={`w-24 font-black text-right outline-none bg-transparent rounded focus:bg-slate-100 px-1 ${item.yieldRate.includes('↑') ? 'text-red-600' : item.yieldRate.includes('↓') ? 'text-emerald-600' : 'text-blue-600'}`} 
                              value={item.yieldRate} 
                              onChange={e => handleUpdateQuote(item.id, 'yieldRate', e.target.value)} 
                            />
                            <input className="w-14 text-slate-400 text-xs text-center border-b border-dashed border-slate-200" value={item.volume} placeholder="量" onChange={e => handleUpdateQuote(item.id, 'volume', e.target.value)} />
                            <input className="flex-1 text-slate-400 italic text-xs truncate opacity-60 hover:opacity-100 focus:opacity-100 transition-opacity" value={item.remarks} placeholder="备注..." onChange={e => handleUpdateQuote(item.id, 'remarks', e.target.value)} />
                            <button onClick={() => handleDeleteQuote(item.id)} className="opacity-0 group-hover:opacity-100 text-red-300 hover:text-red-500 transition-all p-1 hover:bg-red-50 rounded">
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path d="M6 18L18 6M6 6l12 12" strokeWidth="2" strokeLinecap="round" /></svg>
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                  {groupedQuotes.length === 0 && (
                    <div className="text-center py-32 flex flex-col items-center gap-4">
                      <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center text-2xl grayscale opacity-50">📑</div>
                      <p className="text-slate-300 italic text-sm">还没有报价数据，请先通过左侧 AI 解析</p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </main>
      <footer className="p-8 text-center">
        <p className="text-[10px] text-slate-300 font-bold uppercase tracking-widest mb-1">Professional NCD Engine • Powered by Gemini AI</p>
        <p className="text-[9px] text-slate-200">仅供参考，请以最终成交为准</p>
      </footer>
    </div>
  );
};

export default App;
