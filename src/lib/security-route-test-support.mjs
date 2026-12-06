import { strict as assert } from "node:assert";

export const TEST_IDS = {
  user: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  staff: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  session1: "11111111-1111-4111-8111-111111111111",
  session2: "22222222-2222-4222-8222-222222222222",
  class1: "33333333-3333-4333-8333-333333333333",
  class2: "44444444-4444-4444-8444-444444444444",
  section1: "55555555-5555-4555-8555-555555555555",
  section2: "66666666-6666-4666-8666-666666666666",
  subject1: "77777777-7777-4777-8777-777777777777",
  subject2: "88888888-8888-4888-8888-888888888888",
  student: "99999999-9999-4999-8999-999999999999",
  attendanceSession: "abababab-abab-4bab-8bab-abababababab",
  attendanceRecord: "cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcdcd",
  homework1: "efefefef-efef-4fef-8fef-efefefefefef",
  homework2: "12121212-1212-4212-8212-121212121212",
  homeworkCross: "34343434-3434-4434-8434-343434343434",
  teacherUser: "56565656-5656-4565-8565-565656565656",
  teacherStaff: "78787878-7878-4787-8787-787878787878",
};

export class NextResponse extends Response {
  static json(body, init = {}) {
    const headers = new Headers(init.headers);
    headers.set("content-type", "application/json");
    return new NextResponse(JSON.stringify(body), { ...init, headers });
  }
}

const calls = {
  queries: [],
  rpc: [],
  auth: [],
  invites: [],
};

let fixture;

function clearCalls() {
  for (const entries of Object.values(calls)) entries.length = 0;
}

function defaultRpcData(name) {
  if (name === "check_teacher_registration_rate_limit") return true;
  if (name === "register_teacher_staff") return TEST_IDS.teacherStaff;
  if (name === "homework_teacher_can_manage") return false;
  return false;
}

function parseOrExpression(expression, row) {
  const groups = [...expression.matchAll(/and\(([^()]*)\)/g)];

  return groups.some(([, group]) =>
    group.split(",").every((condition) => {
      const [column, operator, ...valueParts] = condition.split(".");
      const value = valueParts.join(".");

      if (operator === "eq") return row[column] === value;
      if (operator === "is" && value === "null") {
        return row[column] === null || row[column] === undefined;
      }

      return false;
    })
  );
}

class MockQuery {
  constructor(table, clientKind) {
    this.table = table;
    this.filters = [];
    this.orExpressions = [];
    this.orders = [];
    this.maxRows = null;
    this.log = {
      table,
      clientKind,
      executed: false,
      filters: this.filters,
      orExpressions: this.orExpressions,
    };
    calls.queries.push(this.log);
  }

  select() {
    this.log.columns = arguments[0];
    return this;
  }

  eq(column, value) {
    this.filters.push({ operator: "eq", column, value });
    return this;
  }

  in(column, values) {
    this.filters.push({ operator: "in", column, values: [...values] });
    return this;
  }

  lte(column, value) {
    this.filters.push({ operator: "lte", column, value });
    return this;
  }

  gte(column, value) {
    this.filters.push({ operator: "gte", column, value });
    return this;
  }

  lt(column, value) {
    this.filters.push({ operator: "lt", column, value });
    return this;
  }

  order(column, options) {
    this.orders.push({ column, ascending: options?.ascending !== false });
    return this;
  }

  limit(count) {
    this.maxRows = count;
    return this;
  }

  range(from, to) {
    this.rangeStart = from;
    this.rangeEnd = to;
    return this;
  }

  or(expression) {
    this.orExpressions.push(expression);
    return this;
  }

  insert() {
    return this;
  }

  update() {
    return this;
  }

  async result() {
    this.log.executed = true;
    if (fixture.queryErrors[this.table]) {
      return { data: null, error: fixture.queryErrors[this.table] };
    }

    let rows = [...(fixture.tables[this.table] || [])].filter((row) =>
      this.filters.every((filter) => {
        if (filter.operator === "eq") {
          return row[filter.column] === filter.value;
        }
        if (filter.operator === "in") {
          return filter.values.includes(row[filter.column]);
        }
        if (filter.operator === "lte") {
          return row[filter.column] <= filter.value;
        }
        if (filter.operator === "gte") {
          return row[filter.column] >= filter.value;
        }
        if (filter.operator === "lt") {
          return row[filter.column] < filter.value;
        }
        return false;
      })
    );
    if (fixture.rowFilter) {
      rows = rows.filter((row) => fixture.rowFilter(this.table, row, this.log.clientKind));
    }

    if (this.orExpressions.length) {
      rows = rows.filter((row) =>
        this.orExpressions.every((expression) =>
          parseOrExpression(expression, row)
        )
      );
    }

    for (const order of [...this.orders].reverse()) {
      rows.sort((a, b) => {
        const comparison = String(a[order.column] ?? "").localeCompare(
          String(b[order.column] ?? ""),
          undefined,
          { numeric: true }
        );
        return order.ascending ? comparison : -comparison;
      });
    }

    if (this.rangeStart !== undefined) {
      rows = rows.slice(this.rangeStart, this.rangeEnd + 1);
    }
    if (this.maxRows !== null) rows = rows.slice(0, this.maxRows);
    return { data: rows, error: null };
  }

  async maybeSingle() {
    const { data, error } = await this.result();
    return { data: data[0] || null, error };
  }

  async single() {
    const { data, error } = await this.result();
    return { data: data[0] || null, error };
  }

  then(onFulfilled, onRejected) {
    return this.result().then(onFulfilled, onRejected);
  }
}

function makeClient(clientKind) {
  return {
    auth: {
      async getUser() {
        calls.auth.push("getUser");
        return {
          data: { user: fixture.user },
          error: fixture.authError,
        };
      },
      admin: {
        async inviteUserByEmail(email, options) {
          calls.invites.push({ email, options });
          return fixture.invitation;
        },
        async deleteUser(userId) {
          return { data: { user: { id: userId } }, error: null };
        },
      },
    },
    from(table) {
      return new MockQuery(table, clientKind);
    },
    async rpc(name, parameters) {
      calls.rpc.push({ name, parameters });
      const configured = fixture.rpcData[name];
      const data =
        typeof configured === "function"
          ? await configured(parameters)
          : configured === undefined
            ? defaultRpcData(name)
            : configured;
      return { data, error: fixture.rpcErrors[name] || null };
    },
    storage: {
      from() {
        return {
          async createSignedUrl(path) {
            return { data: { signedUrl: `https://fixture.invalid/${path}` }, error: null };
          },
        };
      },
    },
  };
}

export function configureFixture(options = {}) {
  clearCalls();

  const profileRows = Object.hasOwn(options, "profile")
    ? options.profile
      ? [{ id: TEST_IDS.user, ...options.profile }]
      : []
    : [{ id: TEST_IDS.user, is_active: true }];

  const defaultTables = {
    user_profiles: profileRows,
    user_roles: (options.roles || []).map((role_code) => ({
      user_id: TEST_IDS.user,
      roles: { role_code },
    })),
    staff: [
      {
        id: TEST_IDS.staff,
        user_id: TEST_IDS.user,
        employment_status: "active",
      },
    ],
    teacher_subject_allocations: [],
  };

  fixture = {
    user: Object.hasOwn(options, "user")
      ? options.user
      : { id: TEST_IDS.user },
    authError: options.authError || null,
    tables: { ...defaultTables, ...(options.tables || {}) },
    rpcData: options.rpcData || {},
    rpcErrors: options.rpcErrors || {},
    queryErrors: options.queryErrors || {},
    rowFilter: options.rowFilter || null,
    invitation: {
      data: { user: { id: TEST_IDS.teacherUser } },
      error: null,
    },
  };
}

export function getCalls() {
  return calls;
}

export async function createClient() {
  assert.ok(fixture, "Configure an isolated Supabase fixture before invoking a route.");
  return makeClient("session");
}

export function createAdminClient() {
  assert.ok(fixture, "Configure an isolated Supabase fixture before invoking a route.");
  return makeClient("admin");
}
