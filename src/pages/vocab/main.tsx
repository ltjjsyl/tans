import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  BookOpen,
  CheckCircle2,
  Download,
  ExternalLink,
  RotateCw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { sendRuntimeMessage } from '../../shared/messaging';
import { VocabItem } from '../../shared/types';
import '../styles/theme.css';

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function VocabApp() {
  const [list, setList] = useState<VocabItem[]>([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'learning' | 'mastered'>('all');
  const [reviewMode, setReviewMode] = useState(false);
  const [cardIdx, setCardIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);

  const load = async () => {
    const res = await sendRuntimeMessage<{ ok: boolean; list?: VocabItem[] }>({
      type: 'GET_VOCAB',
    });
    if (res?.ok && Array.isArray(res.list)) {
      setList(res.list);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return list.filter((item) => {
      if (filter === 'learning' && item.mastered) return false;
      if (filter === 'mastered' && !item.mastered) return false;
      if (!q) return true;
      return (
        item.word.toLowerCase().includes(q) ||
        item.translation.toLowerCase().includes(q) ||
        (item.context || '').toLowerCase().includes(q)
      );
    });
  }, [list, query, filter]);

  const learningList = useMemo(() => list.filter((i) => !i.mastered), [list]);

  const toggleMastered = async (item: VocabItem) => {
    const res = await sendRuntimeMessage<{ ok: boolean; list?: VocabItem[] }>({
      type: 'UPDATE_VOCAB_ITEM',
      id: item.id,
      patch: { mastered: !item.mastered, reviewCount: item.reviewCount + 1 },
    });
    if (res?.list) setList(res.list);
  };

  const removeItem = async (id: string) => {
    const res = await sendRuntimeMessage<{ ok: boolean; list?: VocabItem[] }>({
      type: 'DELETE_VOCAB_ITEM',
      id,
    });
    if (res?.list) setList(res.list);
  };

  const exportAnkiTsv = () => {
    const lines = list.map((v) =>
      [
        v.word,
        `${v.translation}${v.phonetic ? ` (${v.phonetic})` : ''}`,
        v.context || '',
      ]
        .map((s) => s.replace(/\t|\r|\n/g, ' '))
        .join('\t'),
    );
    downloadFile('tans-vocab-anki.tsv', lines.join('\n'), 'text/tab-separated-values;charset=utf-8');
  };

  const exportJson = () => {
    downloadFile('tans-vocab.json', JSON.stringify(list, null, 2), 'application/json');
  };

  const currentCard = learningList[cardIdx % Math.max(1, learningList.length)];

  return (
    <div style={{ maxWidth: 960, margin: '0 auto', padding: '28px 20px 60px' }}>
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
          marginBottom: 22,
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: 22, display: 'flex', alignItems: 'center', gap: 8 }}>
            <BookOpen size={22} color="#2563eb" /> Tans 轻量化生词本
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
            阅读网页与 PDF 时一键收藏，未掌握词汇在英文技术文章中会自动弱高亮提示。
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button
            className={`btn ${reviewMode ? 'btn-primary' : ''}`}
            disabled={learningList.length === 0}
            onClick={() => {
              setReviewMode((v) => !v);
              setCardIdx(0);
              setFlipped(false);
            }}
          >
            <Sparkles size={15} /> {reviewMode ? '返回列表' : `闪卡复习 (${learningList.length})`}
          </button>
          <button className="btn" disabled={list.length === 0} onClick={exportAnkiTsv}>
            <Download size={15} /> 导出 Anki TSV
          </button>
          <button className="btn" disabled={list.length === 0} onClick={exportJson}>
            导出 JSON
          </button>
        </div>
      </header>

      {/* Stats */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: 12,
          marginBottom: 20,
        }}
      >
        <div className="card" style={{ padding: 14 }}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>总计词汇</div>
          <div style={{ fontSize: 24, fontWeight: 700, marginTop: 2 }}>{list.length}</div>
        </div>
        <div className="card" style={{ padding: 14 }}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>学习中</div>
          <div style={{ fontSize: 24, fontWeight: 700, color: '#2563eb', marginTop: 2 }}>
            {learningList.length}
          </div>
        </div>
        <div className="card" style={{ padding: 14 }}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>已掌握</div>
          <div style={{ fontSize: 24, fontWeight: 700, color: '#10b981', marginTop: 2 }}>
            {list.length - learningList.length}
          </div>
        </div>
      </div>

      {reviewMode && currentCard ? (
        <div className="card" style={{ padding: 32, textAlign: 'center' }}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 14 }}>
            闪卡 {(cardIdx % learningList.length) + 1} / {learningList.length}
          </div>
          <div style={{ fontSize: 30, fontWeight: 700, marginBottom: 8 }}>{currentCard.word}</div>
          {currentCard.phonetic && (
            <div style={{ fontSize: 14, color: 'var(--text-muted)', marginBottom: 16 }}>
              {currentCard.phonetic}
            </div>
          )}
          {currentCard.context && (
            <div
              style={{
                maxWidth: 620,
                margin: '0 auto 20px',
                padding: '10px 14px',
                borderRadius: 8,
                background: '#f8fafc',
                color: '#475569',
                fontSize: 13.5,
                lineHeight: 1.6,
              }}
            >
              “{currentCard.context}”
            </div>
          )}

          {flipped ? (
            <div style={{ margin: '20px 0' }}>
              <div style={{ fontSize: 20, fontWeight: 600, color: '#2563eb', marginBottom: 8 }}>
                {currentCard.translation}
              </div>
              {currentCard.definition && (
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                  {currentCard.definition}
                </div>
              )}
            </div>
          ) : (
            <button className="btn btn-primary" onClick={() => setFlipped(true)}>
              <RotateCw size={15} /> 显示释义
            </button>
          )}

          {flipped && (
            <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginTop: 22 }}>
              <button
                className="btn"
                onClick={() => {
                  setCardIdx((i) => i + 1);
                  setFlipped(false);
                }}
              >
                稍后再看
              </button>
              <button
                className="btn btn-primary"
                onClick={async () => {
                  await toggleMastered(currentCard);
                  setFlipped(false);
                }}
              >
                <CheckCircle2 size={15} /> 已掌握
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
              <Search
                size={15}
                style={{ position: 'absolute', left: 10, top: 11, color: '#94a3b8' }}
              />
              <input
                className="input"
                style={{ paddingLeft: 32 }}
                placeholder="搜索单词、释义或例句…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              {(['all', 'learning', 'mastered'] as const).map((tab) => (
                <button
                  key={tab}
                  className={`btn ${filter === tab ? 'btn-primary' : ''}`}
                  onClick={() => setFilter(tab)}
                >
                  {tab === 'all' ? '全部' : tab === 'learning' ? '学习中' : '已掌握'}
                </button>
              ))}
            </div>
          </div>

          {filtered.length === 0 ? (
            <div
              className="card"
              style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)', fontSize: 14 }}
            >
              还没有收藏的词汇。在任意英文网页或 PDF 中划词，点击“收藏生词本”即可加入。
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {filtered.map((item) => (
                <div
                  key={item.id}
                  className="card"
                  style={{
                    padding: '14px 16px',
                    display: 'flex',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    gap: 14,
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 16 }}>{item.word}</strong>
                      {item.phonetic && (
                        <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                          {item.phonetic}
                        </span>
                      )}
                      {item.mastered && (
                        <span
                          className="badge"
                          style={{ background: '#d1fae5', color: '#047857' }}
                        >
                          已掌握
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 14.5, color: '#1e293b', marginTop: 4, fontWeight: 500 }}>
                      {item.translation}
                    </div>
                    {item.context && (
                      <div
                        style={{
                          fontSize: 12.5,
                          color: 'var(--text-muted)',
                          marginTop: 6,
                          lineHeight: 1.5,
                        }}
                      >
                        {item.context}
                      </div>
                    )}
                    {item.sourceTitle && (
                      <div style={{ marginTop: 6, fontSize: 11.5, color: '#64748b' }}>
                        来源：
                        {item.sourceUrl ? (
                          <a
                            href={item.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            style={{ color: '#2563eb', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 3 }}
                          >
                            {item.sourceTitle} <ExternalLink size={11} />
                          </a>
                        ) : (
                          item.sourceTitle
                        )}
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      className="btn"
                      onClick={() => toggleMastered(item)}
                      title={item.mastered ? '标记为学习中' : '标记为已掌握'}
                    >
                      <CheckCircle2 size={15} color={item.mastered ? '#10b981' : '#94a3b8'} />
                    </button>
                    <button
                      className="btn btn-danger"
                      onClick={() => removeItem(item.id)}
                      title="删除"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<VocabApp />);
