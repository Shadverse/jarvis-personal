import { normalizeMemoryText } from "./memory-context.mjs";

export function openWorkspaceSearch(db, { customer = false } = {}) {
  db.function("workspace_normalize", { deterministic: true }, normalizeMemoryText);
  const search = db.prepare(`
    WITH authorized(kind,id,title,projectId,project,changed,content) AS (
      SELECT 'project',p.id,p.name,p.id,p.name,p.created,p.name FROM workspace_projects p WHERE p.owner=$owner
      UNION ALL SELECT 'task',t.id,t.title,p.id,p.name,t.created,t.title
        FROM project_tasks t JOIN workspace_projects p ON p.id=t.project_id WHERE p.owner=$owner
      UNION ALL SELECT 'note',n.id,substr(n.text,1,120),n.project_id,p.name,n.updated,n.text
        FROM personal_notes n LEFT JOIN workspace_projects p ON p.id=n.project_id AND p.owner=n.owner
        WHERE n.owner=$owner AND (n.project_id IS NULL OR p.id IS NOT NULL)
      UNION ALL SELECT 'file',d.id,d.name,d.project_id,p.name,d.created,d.name
        FROM private_documents d LEFT JOIN workspace_projects p ON p.id=d.project_id AND p.owner=d.owner
        WHERE d.owner=$owner AND (d.project_id IS NULL OR p.id IS NOT NULL)
      UNION ALL SELECT 'conversation',c.id,c.title,c.project_id,p.name,c.updated,c.title
        FROM conversation_threads c LEFT JOIN workspace_projects p ON p.id=c.project_id AND p.owner=c.owner
        WHERE $conversations=1 AND c.owner=$owner AND (c.project_id IS NULL OR p.id IS NOT NULL)
      UNION ALL SELECT 'meeting',m.id,m.title,p.id,p.name,m.created,m.title
        FROM meetings m JOIN workspace_projects p ON p.id=m.project AND p.owner=m.owner
        WHERE $meetings=1 AND m.owner=$owner AND m.expires>$now
      ${customer ? "" : `UNION ALL SELECT 'research',CAST(h.id AS TEXT),substr(h.query,1,120),h.project_id,p.name,h.searched,h.query
        FROM research_history h LEFT JOIN workspace_projects p ON p.id=h.project_id AND p.owner=h.owner
        WHERE $research=1 AND h.owner=$owner AND h.searched>$now-2592000000
          AND (h.project_id IS NULL OR p.id IS NOT NULL)`}
    )
    SELECT kind,id,title,projectId,project FROM authorized a
    WHERE ($project IS NULL OR projectId=$project) AND (
      instr(workspace_normalize(content),$query)>0
      OR (kind='file' AND EXISTS (
        SELECT 1 FROM private_document_ocr o WHERE o.document=a.id AND instr(workspace_normalize(o.text),$query)>0))
      OR (kind='conversation' AND EXISTS (
        SELECT 1 FROM conversation_turns t WHERE t.owner=$owner AND t.thread_id=a.id
          AND (instr(workspace_normalize(t.message),$query)>0 OR instr(workspace_normalize(t.reply),$query)>0)))
      OR (kind='meeting' AND EXISTS (
        SELECT 1 FROM meeting_entries e WHERE e.meeting=a.id AND instr(workspace_normalize(e.text),$query)>0)))
    ORDER BY changed DESC, kind, id LIMIT 40
  `);
  return (owner, query, project, permissions) => {
    if (typeof query !== "string" || query.length > 120 || /[\x00-\x1f\x7f]/u.test(query)) return null;
    const normalized = normalizeMemoryText(query).trim();
    if (!normalized) return null;
    return search.all({ owner, query: normalized, project, now: Date.now(),
      conversations: Number(permissions.conversations), meetings: Number(permissions.meetings),
      ...(customer ? {} : { research: Number(permissions.research) }) });
  };
}
