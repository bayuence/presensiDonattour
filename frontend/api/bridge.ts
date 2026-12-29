import crypto from 'crypto';

export const isBridgeEnabled = () =>
  Boolean(process.env.PRESENSI_BRIDGE_URL && process.env.PRESENSI_BRIDGE_SECRET);

const getBridgeConfig = () => ({
  url: (process.env.PRESENSI_BRIDGE_URL || '').replace(/\/$/, ''),
  secret: process.env.PRESENSI_BRIDGE_SECRET || '',
});

export async function bridgeQuery<T = any>(sql: string, params: any[] = []): Promise<T[]> {
  const { url, secret } = getBridgeConfig();
  const res = await fetch(`${url}/query`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${secret}`,
    },
    body: JSON.stringify({ sql, params: serializeParams(params), mode: 'select' }),
  });
  const text = await res.text();
  let json: any;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`Bridge query non-JSON (${res.status}): ${text.slice(0, 200)}`);
  }
  if (!res.ok || !json.ok) {
    throw new Error(json.error || json.message || `Bridge query failed (${res.status})`);
  }
  return (json.rows || []) as T[];
}

export async function bridgeExecute(sql: string, params: any[] = []): Promise<number> {
  const { url, secret } = getBridgeConfig();
  const res = await fetch(`${url}/query`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${secret}`,
    },
    body: JSON.stringify({ sql, params: serializeParams(params), mode: 'execute' }),
  });
  const text = await res.text();
  let json: any;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`Bridge execute non-JSON (${res.status}): ${text.slice(0, 200)}`);
  }
  if (!res.ok || !json.ok) {
    throw new Error(json.error || json.message || `Bridge execute failed (${res.status})`);
  }
  return Number(json.affectedRows || 0);
}

const pad2 = (n: number) => String(n).padStart(2, '0');
const pad3 = (n: number) => String(n).padStart(3, '0');

export const toMysqlDateTime = (d: Date): string =>
  `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ` +
  `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}.${pad3(d.getUTCMilliseconds())}`;

const serializeParams = (params: any[]): any[] =>
  params.map((p) => {
    if (p instanceof Date) return toMysqlDateTime(p);
    if (typeof p === 'boolean') return p ? 1 : 0;
    return p === undefined ? null : p;
  });

const TABLE_MAP: Record<string, string> = {
  user: 'user',
  division: 'division',
  location: 'location',
  shift: 'shift',
  schedule: 'schedule',
  attendance: 'attendance',
  overtime: 'overtime',
  leaveRequest: 'leaverequest',
  shiftChangeRequest: 'shiftchangerequest',
  kontenRecord: 'kontenrecord',
  feeSettings: 'feesettings',
};

const DATE_COLS = new Set(['timestamp', 'createdAt', 'updatedAt']);
const BOOL_COLS = new Set(['isFyp']);

const normalizeRow = (row: Record<string, any>): Record<string, any> => {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(row)) {
    if (DATE_COLS.has(k) && typeof v === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(v)) {
      out[k] = new Date(v.replace(' ', 'T') + 'Z');
    } else if (BOOL_COLS.has(k) && (v === 0 || v === 1)) {
      out[k] = v === 1;
    } else {
      out[k] = v;
    }
  }
  return out;
};

const RELATIONS: Record<string, Record<string, { type: 'one' | 'many'; target: string; fk: string; pk?: string }>> = {
  user: {
    division: { type: 'one', target: 'division', fk: 'divisionId' },
    schedules: { type: 'many', target: 'schedule', fk: 'userId' },
    attendances: { type: 'many', target: 'attendance', fk: 'userId' },
  },
  division: {
    shifts: { type: 'many', target: 'shift', fk: 'divisionId' },
    users: { type: 'many', target: 'user', fk: 'divisionId' },
  },
  location: {
    shifts: { type: 'many', target: 'shift', fk: 'locationId' },
  },
  shift: {
    division: { type: 'one', target: 'division', fk: 'divisionId' },
    location: { type: 'one', target: 'location', fk: 'locationId' },
  },
  schedule: {
    user: { type: 'one', target: 'user', fk: 'userId' },
    shift: { type: 'one', target: 'shift', fk: 'shiftId' },
  },
  attendance: {
    user: { type: 'one', target: 'user', fk: 'userId' },
  },
  shiftChangeRequest: {
    user: { type: 'one', target: 'user', fk: 'userId' },
  },
  kontenRecord: {
    user: { type: 'one', target: 'user', fk: 'userId' },
  },
};

function buildWhere(modelName: string, where: any, params: any[], alias?: string): string {
  if (!where || Object.keys(where).length === 0) return '';
  const clauses: string[] = [];
  const colRef = (c: string) => (alias ? `${alias}.\`${c}\`` : `\`${c}\``);

  for (const [key, val] of Object.entries(where)) {
    if (val === undefined) continue;
    if (key === 'AND' && Array.isArray(val)) {
      const sub = val.map((w) => buildWhere(modelName, w, params, alias)).filter(Boolean);
      if (sub.length) clauses.push(`(${sub.join(' AND ')})`);
      continue;
    }
    if (key === 'OR' && Array.isArray(val)) {
      const sub = val.map((w) => buildWhere(modelName, w, params, alias)).filter(Boolean);
      if (sub.length) clauses.push(`(${sub.join(' OR ')})`);
      continue;
    }

    const rel = RELATIONS[modelName]?.[key];
    if (rel && rel.type === 'one' && val && typeof val === 'object') {
      const subParams: any[] = [];
      const subWhere = buildWhere(rel.target, val, subParams);
      if (subWhere) {
        clauses.push(`${colRef(rel.fk)} IN (SELECT \`id\` FROM \`${TABLE_MAP[rel.target]}\` WHERE ${subWhere})`);
        params.push(...subParams);
      }
      continue;
    }

    if (val === null) {
      clauses.push(`${colRef(key)} IS NULL`);
    } else if (typeof val === 'object' && !Array.isArray(val) && !(val instanceof Date)) {
      const opObj = val as Record<string, any>;
      if ('equals' in opObj) {
        if (opObj.equals === null) clauses.push(`${colRef(key)} IS NULL`);
        else { clauses.push(`${colRef(key)} = ?`); params.push(opObj.equals); }
      }
      if ('not' in opObj) {
        if (opObj.not === null) clauses.push(`${colRef(key)} IS NOT NULL`);
        else { clauses.push(`(${colRef(key)} IS NULL OR ${colRef(key)} != ?)`); params.push(opObj.not); }
      }
      if ('in' in opObj && Array.isArray(opObj.in)) {
        if (opObj.in.length === 0) clauses.push('1 = 0');
        else {
          clauses.push(`${colRef(key)} IN (${opObj.in.map(() => '?').join(',')})`);
          params.push(...opObj.in);
        }
      }
      if ('notIn' in opObj && Array.isArray(opObj.notIn) && opObj.notIn.length > 0) {
        clauses.push(`${colRef(key)} NOT IN (${opObj.notIn.map(() => '?').join(',')})`);
        params.push(...opObj.notIn);
      }
      if ('gte' in opObj) { clauses.push(`${colRef(key)} >= ?`); params.push(opObj.gte); }
      if ('gt' in opObj) { clauses.push(`${colRef(key)} > ?`); params.push(opObj.gt); }
      if ('lte' in opObj) { clauses.push(`${colRef(key)} <= ?`); params.push(opObj.lte); }
      if ('lt' in opObj) { clauses.push(`${colRef(key)} < ?`); params.push(opObj.lt); }
      if ('startsWith' in opObj) { clauses.push(`${colRef(key)} LIKE ?`); params.push(`${opObj.startsWith}%`); }
      if ('contains' in opObj) { clauses.push(`LOWER(${colRef(key)}) LIKE LOWER(?)`); params.push(`%${opObj.contains}%`); }
    } else {
      clauses.push(`${colRef(key)} = ?`);
      params.push(val);
    }
  }
  return clauses.join(' AND ');
}

function buildSelectCols(modelName: string, select?: Record<string, any>): string {
  if (!select) return '*';
  const cols: string[] = ['`id`'];
  for (const [k, v] of Object.entries(select)) {
    if (!v || k === 'id') continue;
    if (RELATIONS[modelName]?.[k]) {
      const rel = RELATIONS[modelName][k];
      if (rel.type === 'one' && !cols.includes(`\`${rel.fk}\``)) {
        cols.push(`\`${rel.fk}\``);
      }
    } else {
      cols.push(`\`${k}\``);
    }
  }
  return cols.join(', ');
}

async function attachRelations(modelName: string, rows: any[], include?: Record<string, any>, select?: Record<string, any>) {
  if (rows.length === 0) return rows;
  const spec = include || select;
  if (!spec) return rows;

  const rels = RELATIONS[modelName] || {};
  for (const [relName, relCfg] of Object.entries(rels)) {
    const relSpec = spec[relName];
    if (!relSpec) continue;

    const childInclude = typeof relSpec === 'object' ? relSpec.include : undefined;
    const childSelect = typeof relSpec === 'object' ? relSpec.select : undefined;

    if (relCfg.type === 'one') {
      const fkVals = [...new Set(rows.map((r) => r[relCfg.fk]).filter(Boolean))];
      if (fkVals.length === 0) {
        rows.forEach((r) => (r[relName] = null));
        continue;
      }
      const cols = buildSelectCols(relCfg.target, childSelect);
      const childRows = (await bridgeQuery(
        `SELECT ${cols} FROM \`${TABLE_MAP[relCfg.target]}\` WHERE \`id\` IN (${fkVals.map(() => '?').join(',')})`,
        fkVals
      )).map(normalizeRow);
      await attachRelations(relCfg.target, childRows, childInclude, childSelect);
      const map = new Map(childRows.map((c) => [c.id, c]));
      rows.forEach((r) => (r[relName] = r[relCfg.fk] ? map.get(r[relCfg.fk]) || null : null));
    } else if (relCfg.type === 'many') {
      const pkVals = [...new Set(rows.map((r) => r.id).filter(Boolean))];
      if (pkVals.length === 0) {
        rows.forEach((r) => (r[relName] = []));
        continue;
      }
      const cols = buildSelectCols(relCfg.target, childSelect);
      const childRows = (await bridgeQuery(
        `SELECT ${cols} FROM \`${TABLE_MAP[relCfg.target]}\` WHERE \`${relCfg.fk}\` IN (${pkVals.map(() => '?').join(',')})`,
        pkVals
      )).map(normalizeRow);
      await attachRelations(relCfg.target, childRows, childInclude, childSelect);
      const grouped = new Map<string, any[]>();
      for (const c of childRows) {
        const list = grouped.get(c[relCfg.fk]) || [];
        list.push(c);
        grouped.set(c[relCfg.fk], list);
      }
      rows.forEach((r) => (r[relName] = grouped.get(r.id) || []));
    }
  }
  return rows;
}

function createModelDelegate(modelName: string) {
  const table = TABLE_MAP[modelName];
  return {
    async findMany(args: any = {}) {
      const params: any[] = [];
      const cols = buildSelectCols(modelName, args.select);
      let sql = `SELECT ${cols} FROM \`${table}\``;
      const whereSql = buildWhere(modelName, args.where, params);
      if (whereSql) sql += ` WHERE ${whereSql}`;
      if (args.orderBy) {
        const orders = Array.isArray(args.orderBy) ? args.orderBy : [args.orderBy];
        const parts = orders.flatMap((o: any) =>
          Object.entries(o).map(([k, dir]) => `\`${k}\` ${String(dir).toUpperCase() === 'DESC' ? 'DESC' : 'ASC'}`)
        );
        if (parts.length) sql += ` ORDER BY ${parts.join(', ')}`;
      }
      if (args.take) sql += ` LIMIT ${Number(args.take)}`;
      if (args.skip) sql += ` OFFSET ${Number(args.skip)}`;
      const rows = (await bridgeQuery(sql, params)).map(normalizeRow);
      return attachRelations(modelName, rows, args.include, args.select);
    },

    async findFirst(args: any = {}) {
      const rows = await this.findMany({ ...args, take: 1 });
      return rows[0] || null;
    },

    async findUnique(args: any = {}) {
      return this.findFirst(args);
    },

    async count(args: any = {}) {
      const params: any[] = [];
      let sql = `SELECT COUNT(*) AS cnt FROM \`${table}\``;
      const whereSql = buildWhere(modelName, args.where, params);
      if (whereSql) sql += ` WHERE ${whereSql}`;
      const rows = await bridgeQuery<{ cnt: number }>(sql, params);
      return Number(rows[0]?.cnt || 0);
    },

    async create(args: any = {}) {
      const data = { ...(args.data || {}) };
      if (!data.id) data.id = crypto.randomUUID();
      if (table === 'attendance' && data.timestamp === undefined) {
        data.timestamp = new Date();
      }
      if (['schedule', 'overtime', 'leaverequest', 'shiftchangerequest', 'kontenrecord', 'user', 'division', 'location', 'shift'].includes(table) && data.createdAt === undefined) {
        data.createdAt = new Date();
      }
      if (['user', 'leaverequest', 'shiftchangerequest', 'kontenrecord', 'feesettings'].includes(table) && data.updatedAt === undefined) {
        data.updatedAt = new Date();
      }
      if (table === 'overtime' && data.status === undefined) data.status = 'approved';
      if (table === 'leaverequest' && data.status === undefined) data.status = 'pending';
      if (table === 'shiftchangerequest' && data.status === undefined) data.status = 'pending';
      if (table === 'kontenrecord') {
        if (data.isFyp === undefined) data.isFyp = false;
        if (data.feeFyp === undefined) data.feeFyp = 0;
      }
      const keys = Object.keys(data).filter((k) => data[k] !== undefined);
      const vals = keys.map((k) => data[k]);
      const sql = `INSERT INTO \`${table}\` (${keys.map((k) => `\`${k}\``).join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`;
      await bridgeExecute(sql, vals);
      return this.findUnique({ where: { id: data.id }, include: args.include, select: args.select });
    },

    async createMany(args: any = {}) {
      const items = Array.isArray(args.data) ? args.data : [];
      let count = 0;
      for (const item of items) {
        const data = { ...(item || {}) };
        if (!data.id) data.id = crypto.randomUUID();
        if (table === 'attendance' && data.timestamp === undefined) data.timestamp = new Date();
        if (['schedule', 'overtime', 'leaverequest', 'shiftchangerequest', 'kontenrecord', 'user', 'division', 'location', 'shift'].includes(table) && data.createdAt === undefined) {
          data.createdAt = new Date();
        }
        const keys = Object.keys(data).filter((k) => data[k] !== undefined);
        const vals = keys.map((k) => data[k]);
        const sql = `INSERT INTO \`${table}\` (${keys.map((k) => `\`${k}\``).join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`;
        count += await bridgeExecute(sql, vals);
      }
      return { count };
    },

    async update(args: any = {}) {
      const data = { ...(args.data || {}) };
      if (['user', 'leaverequest', 'shiftchangerequest', 'kontenrecord', 'feesettings'].includes(table) && data.updatedAt === undefined) {
        data.updatedAt = new Date();
      }
      if (table === 'overtime' && data.status === undefined) data.status = 'approved';
      if (table === 'leaverequest' && data.status === undefined) data.status = 'pending';
      if (table === 'shiftchangerequest' && data.status === undefined) data.status = 'pending';
      if (table === 'kontenrecord') {
        if (data.isFyp === undefined) data.isFyp = false;
        if (data.feeFyp === undefined) data.feeFyp = 0;
      }
      const keys = Object.keys(data).filter((k) => data[k] !== undefined);
      if (keys.length === 0) return this.findUnique({ where: args.where, include: args.include, select: args.select });
      const params = keys.map((k) => data[k]);
      const whereSql = buildWhere(modelName, args.where, params);
      const sql = `UPDATE \`${table}\` SET ${keys.map((k) => `\`${k}\` = ?`).join(', ')}${whereSql ? ` WHERE ${whereSql}` : ''}`;
      await bridgeExecute(sql, params);
      return this.findFirst({ where: args.where, include: args.include, select: args.select });
    },

    async upsert(args: any = {}) {
      const flatWhere: Record<string, any> = {};
      for (const [k, v] of Object.entries(args.where || {})) {
        if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)) {
          Object.assign(flatWhere, v);
        } else {
          flatWhere[k] = v;
        }
      }
      const existing = await this.findFirst({ where: flatWhere });
      if (existing) {
        return this.update({
          where: { id: existing.id },
          data: args.update || {},
          include: args.include,
          select: args.select,
        });
      }
      return this.create({
        data: args.create || {},
        include: args.include,
        select: args.select,
      });
    },

    async updateMany(args: any = {}) {
      const data = { ...(args.data || {}) };
      const keys = Object.keys(data).filter((k) => data[k] !== undefined);
      if (keys.length === 0) return { count: 0 };
      const params = keys.map((k) => data[k]);
      const whereSql = buildWhere(modelName, args.where, params);
      const sql = `UPDATE \`${table}\` SET ${keys.map((k) => `\`${k}\` = ?`).join(', ')}${whereSql ? ` WHERE ${whereSql}` : ''}`;
      const count = await bridgeExecute(sql, params);
      return { count };
    },

    async delete(args: any = {}) {
      const existing = await this.findUnique({ where: args.where });
      const params: any[] = [];
      const whereSql = buildWhere(modelName, args.where, params);
      await bridgeExecute(`DELETE FROM \`${table}\`${whereSql ? ` WHERE ${whereSql}` : ''}`, params);
      return existing;
    },

    async deleteMany(args: any = {}) {
      const params: any[] = [];
      const whereSql = buildWhere(modelName, args.where, params);
      const count = await bridgeExecute(`DELETE FROM \`${table}\`${whereSql ? ` WHERE ${whereSql}` : ''}`, params);
      return { count };
    },
  };
}

function adaptPgSqlToMysql(sql: string): string {
  return sql
    .replace(/"LeaveRequest"/g, '`leaverequest`')
    .replace(/"Overtime"/g, '`overtime`')
    .replace(/"User"/g, '`user`')
    .replace(/"Division"/g, '`division`')
    .replace(/"([a-zA-Z0-9_]+)"/g, '`$1`')
    .replace(/\$\d+/g, '?')
    .replace(/\bNOW\(\)/gi, 'UTC_TIMESTAMP(3)')
    .replace(/CREATE TABLE IF NOT EXISTS[\s\S]*/i, 'SELECT 1')
    .replace(/ALTER TABLE[\s\S]*/i, 'SELECT 1');
}

export function createBridgePrisma() {
  return {
    user: createModelDelegate('user'),
    division: createModelDelegate('division'),
    location: createModelDelegate('location'),
    shift: createModelDelegate('shift'),
    schedule: createModelDelegate('schedule'),
    attendance: createModelDelegate('attendance'),
    overtime: createModelDelegate('overtime'),
    leaveRequest: createModelDelegate('leaveRequest'),
    shiftChangeRequest: createModelDelegate('shiftChangeRequest'),
    kontenRecord: createModelDelegate('kontenRecord'),
    feeSettings: createModelDelegate('feeSettings'),
    async $queryRaw(strings: TemplateStringsArray, ...values: any[]) {
      const sql = adaptPgSqlToMysql(strings.join('?'));
      return (await bridgeQuery(sql, values)).map(normalizeRow);
    },
    async $executeRaw(strings: TemplateStringsArray, ...values: any[]) {
      const sql = adaptPgSqlToMysql(strings.join('?'));
      if (sql.trim() === 'SELECT 1') return 0;
      return bridgeExecute(sql, values);
    },
    async $queryRawUnsafe(sql: string, ...values: any[]) {
      const adapted = adaptPgSqlToMysql(sql);
      return (await bridgeQuery(adapted, values)).map(normalizeRow);
    },
    async $executeRawUnsafe(sql: string, ...values: any[]) {
      const adapted = adaptPgSqlToMysql(sql);
      if (adapted.trim() === 'SELECT 1') return 0;
      return bridgeExecute(adapted, values);
    },
  };
}
