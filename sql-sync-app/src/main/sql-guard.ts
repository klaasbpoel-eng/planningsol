const FORBIDDEN_TSQL_KEYWORDS = new Set([
    'INSERT',
    'UPDATE',
    'DELETE',
    'MERGE',
    'UPSERT',
    'DROP',
    'ALTER',
    'CREATE',
    'TRUNCATE',
    'EXEC',
    'EXECUTE',
    'GRANT',
    'REVOKE',
    'DENY',
    'BACKUP',
    'RESTORE',
    'SHUTDOWN',
    'DBCC',
    'BULK',
    'OPENROWSET',
    'OPENDATASOURCE',
    'OPENQUERY',
    'WAITFOR',
    'KILL',
    'RECONFIGURE',
    'WRITETEXT',
    'UPDATETEXT',
    'READTEXT',
    'INTO',
    'SP_CONFIGURE',
    'SP_EXECUTESQL',
    'SP_ADDLOGIN',
    'SP_ADDSRVROLEMEMBER'
])

/**
 * Validates that a T-SQL query executed against the ERP database is strictly read-only.
 * Allows SELECT, CTEs (WITH ... SELECT), and local @variable prologues (DECLARE @..., SET @...),
 * while blocking any DML, DDL, DCL, stored procedure execution, or SELECT ... INTO.
 */
export function assertReadOnlySelectQuery(rawQuery: string): void {
    if (!rawQuery || typeof rawQuery !== 'string' || !rawQuery.trim()) {
        throw new Error('Lege SQL-query is niet toegestaan.')
    }

    let stripped = ''
    let i = 0
    const n = rawQuery.length
    while (i < n) {
        const ch = rawQuery[i]
        const next = rawQuery[i + 1]

        if (ch === '-' && next === '-') {
            i += 2
            while (i < n && rawQuery[i] !== '\n') i++
            stripped += ' '
            continue
        }

        if (ch === '/' && next === '*') {
            let depth = 1
            i += 2
            while (i < n && depth > 0) {
                if (rawQuery[i] === '/' && rawQuery[i + 1] === '*') {
                    depth++
                    i += 2
                } else if (rawQuery[i] === '*' && rawQuery[i + 1] === '/') {
                    depth--
                    i += 2
                } else {
                    i++
                }
            }
            stripped += ' '
            continue
        }

        if ((ch === 'N' || ch === 'n') && next === "'") {
            i += 2
            while (i < n) {
                if (rawQuery[i] === "'") {
                    if (rawQuery[i + 1] === "'") {
                        i += 2
                        continue
                    }
                    i++
                    break
                }
                i++
            }
            stripped += " '' "
            continue
        }

        if (ch === "'") {
            i++
            while (i < n) {
                if (rawQuery[i] === "'") {
                    if (rawQuery[i + 1] === "'") {
                        i += 2
                        continue
                    }
                    i++
                    break
                }
                i++
            }
            stripped += " '' "
            continue
        }

        if (ch === '[') {
            i++
            while (i < n) {
                if (rawQuery[i] === ']') {
                    if (rawQuery[i + 1] === ']') {
                        i += 2
                        continue
                    }
                    i++
                    break
                }
                i++
            }
            stripped += ' _IDENT_ '
            continue
        }

        if (ch === '"') {
            i++
            while (i < n) {
                if (rawQuery[i] === '"') {
                    if (rawQuery[i + 1] === '"') {
                        i += 2
                        continue
                    }
                    i++
                    break
                }
                i++
            }
            stripped += ' _IDENT_ '
            continue
        }

        stripped += ch
        i++
    }

    const trimmed = stripped.trim()
    if (!trimmed) {
        throw new Error('SQL-query bevat geen uitvoerbare SELECT-instructie.')
    }

    const tokens = trimmed.match(/[a-zA-Z_@#][a-zA-Z0-9_@#$]*/g) || []
    let hasSelect = false
    for (const tok of tokens) {
        if (tok.startsWith('@')) continue
        const upper = tok.toUpperCase()
        if (upper === 'SELECT') hasSelect = true
        if (
            FORBIDDEN_TSQL_KEYWORDS.has(upper) ||
            upper.startsWith('XP_') ||
            upper.startsWith('SP_OA')
        ) {
            throw new Error(
                `Onveilige SQL-instructie geblokkeerd ("${upper}"): alleen read-only SELECT-queries zijn toegestaan op Ramses.`
            )
        }
    }

    if (!hasSelect) {
        throw new Error('Alleen read-only SELECT-queries zijn toegestaan op Ramses.')
    }

    const statements = trimmed
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean)

    for (const stmt of statements) {
        const isAllowedStart =
            /^(SELECT|WITH)\b/i.test(stmt) ||
            /^DECLARE\s+@/i.test(stmt) ||
            /^SET\s+(@|NOCOUNT\b|DATEFIRST\b|DATEFORMAT\b|TRANSACTION\s+ISOLATION\s+LEVEL\s+READ\s+UNCOMMITTED\b)/i.test(stmt)

        if (!isAllowedStart) {
            const firstWord = (stmt.match(/^[a-zA-Z_@#]+/) || [stmt.slice(0, 20)])[0]
            throw new Error(
                `Niet-toegestane SQL-instructie aan begin van statement ("${firstWord}"): alleen SELECT, WITH en lokale @variabelen zijn toegestaan.`
            )
        }
    }
}
