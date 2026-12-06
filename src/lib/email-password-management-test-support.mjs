import { strict as assert } from "node:assert";

export const IDS = {
  admin: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  parent: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  teacher: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  parentUser: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  teacherUser: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
  newUser: "ffffffff-ffff-4fff-8fff-ffffffffffff",
  parentRole: "11111111-1111-4111-8111-111111111111",
  teacherRole: "22222222-2222-4222-8222-222222222222",
};

export class NextResponse extends Response {
  static json(body, init = {}) {
    const headers = new Headers(init.headers);
    headers.set("content-type", "application/json");
    return new NextResponse(JSON.stringify(body), { ...init, headers });
  }
}

let fixture;

function matches(row, filters) {
  return filters.every((filter) => {
    if (filter.operator === "eq") return row[filter.column] === filter.value;
    if (filter.operator === "is") return row[filter.column] === filter.value;
    if (filter.operator === "in") return filter.values.includes(row[filter.column]);
    return false;
  });
}

class MockQuery {
  constructor(table) {
    this.table = table;
    this.operation = "select";
    this.values = null;
    this.filters = [];
    this.rangeStart = null;
    this.rangeEnd = null;
    this.maxRows = null;
    this.returnRows = false;
  }

  select() {
    this.returnRows = true;
    return this;
  }

  eq(column, value) {
    this.filters.push({ operator: "eq", column, value });
    return this;
  }

  is(column, value) {
    this.filters.push({ operator: "is", column, value });
    return this;
  }

  in(column, values) {
    this.filters.push({ operator: "in", column, values });
    return this;
  }

  order(column, options) {
    this.orderBy = { column, ascending: options?.ascending !== false };
    return this;
  }

  range(from, to) {
    this.rangeStart = from;
    this.rangeEnd = to;
    return this;
  }

  limit(count) {
    this.maxRows = count;
    return this;
  }

  insert(values) {
    this.operation = "insert";
    this.values = values;
    return this;
  }

  upsert(values) {
    this.operation = "upsert";
    this.values = values;
    return this;
  }

  update(values) {
    this.operation = "update";
    this.values = values;
    return this;
  }

  delete() {
    this.operation = "delete";
    return this;
  }

  async execute() {
    const rows = fixture.tables[this.table];
    assert.ok(rows, `Unexpected table ${this.table}`);

    if (this.operation === "insert") {
      const inputs = Array.isArray(this.values) ? this.values : [this.values];
      rows.push(...inputs.map((row) => ({ ...row })));
      return { data: this.returnRows ? inputs : null, error: null };
    }

    if (this.operation === "upsert") {
      const inputs = Array.isArray(this.values) ? this.values : [this.values];
      for (const input of inputs) {
        const existing = rows.find((row) => row.id === input.id);
        if (existing) Object.assign(existing, input);
        else rows.push({ ...input });
      }
      return { data: null, error: null };
    }

    let selected = rows.filter((row) => matches(row, this.filters));

    if (this.operation === "update") {
      for (const row of selected) Object.assign(row, this.values);
    } else if (this.operation === "delete") {
      fixture.tables[this.table] = rows.filter(
        (row) => !matches(row, this.filters)
      );
      selected = [];
    } else if (this.table === "user_roles") {
      selected = selected.map((assignment) => ({
        ...assignment,
        roles: fixture.tables.roles.find(
          (role) => role.id === assignment.role_id
        ),
      }));
    }

    if (this.orderBy) {
      selected.sort((left, right) => {
        const comparison = String(left[this.orderBy.column]).localeCompare(
          String(right[this.orderBy.column])
        );
        return this.orderBy.ascending ? comparison : -comparison;
      });
    }
    if (this.rangeStart !== null) {
      selected = selected.slice(this.rangeStart, this.rangeEnd + 1);
    }
    if (this.maxRows !== null) selected = selected.slice(0, this.maxRows);

    return { data: selected, error: null };
  }

  async maybeSingle() {
    const result = await this.execute();
    return { ...result, data: result.data?.[0] || null };
  }

  async single() {
    const result = await this.execute();
    return { ...result, data: result.data?.[0] || null };
  }

  then(resolve, reject) {
    return this.execute().then(resolve, reject);
  }
}

function makeAdmin() {
  return {
    from(table) {
      return new MockQuery(table);
    },
    auth: {
      admin: {
        async listUsers({ page, perPage }) {
          fixture.calls.listUsers += 1;
          const start = (page - 1) * perPage;
          return {
            data: { users: fixture.users.slice(start, start + perPage) },
            error: null,
          };
        },
        async getUserById(id) {
          fixture.calls.getUserById += 1;
          const user = fixture.users.find((item) => item.id === id);
          return user
            ? { data: { user }, error: null }
            : { data: { user: null }, error: { code: "user_not_found" } };
        },
        async createUser(attributes) {
          fixture.calls.createUser.push(attributes);
          if (fixture.creationError) {
            return { data: { user: null }, error: fixture.creationError };
          }
          if (
            fixture.users.some(
              (user) => user.email?.toLowerCase() === attributes.email.toLowerCase()
            )
          ) {
            return {
              data: { user: null },
              error: { code: "email_exists", message: attributes.password },
            };
          }
          const user = {
            id: IDS.newUser,
            email: attributes.email,
            password: attributes.password,
            user_metadata: attributes.user_metadata,
          };
          fixture.users.push(user);
          return { data: { user }, error: null };
        },
        async updateUserById(id, attributes) {
          fixture.calls.updateUserById.push({ id, attributes });
          const conflict = fixture.users.find(
            (user) =>
              user.id !== id &&
              user.email?.toLowerCase() === attributes.email.toLowerCase()
          );
          if (conflict) {
            return {
              data: { user: null },
              error: { code: "email_exists", message: attributes.password },
            };
          }
          const user = fixture.users.find((item) => item.id === id);
          if (!user) {
            return {
              data: { user: null },
              error: { code: "user_not_found" },
            };
          }
          Object.assign(user, attributes);
          return { data: { user }, error: null };
        },
        async deleteUser(id) {
          fixture.calls.deleteUser.push(id);
          fixture.users = fixture.users.filter((user) => user.id !== id);
          return { data: { user: { id } }, error: null };
        },
      },
    },
  };
}

export function configureFixture(options = {}) {
  fixture = {
    authorized: options.authorized !== false,
    actorRoles: options.actorRoles || ["SUPER_ADMIN"],
    creationError: options.creationError || null,
    tables: {
      parents: [],
      staff: [],
      user_profiles: [],
      user_roles: [],
      roles: [
        { id: IDS.parentRole, role_code: "PARENT" },
        { id: IDS.teacherRole, role_code: "TEACHER" },
      ],
      ...(options.tables || {}),
    },
    users: options.users || [],
    calls: {
      createUser: [],
      updateUserById: [],
      deleteUser: [],
      listUsers: 0,
      getUserById: 0,
    },
  };
}

export function getFixture() {
  return fixture;
}

export function createAdminClient() {
  assert.ok(fixture, "Configure the account fixture before invoking a route.");
  return makeAdmin();
}

export async function resolveAuthorizationActor() {
  if (!fixture.authorized) {
    return {
      actor: null,
      response: NextResponse.json({ error: "Unauthorized." }, { status: 401 }),
    };
  }
  return {
    actor: { userId: IDS.admin, roles: fixture.actorRoles },
    response: null,
  };
}

export function requireAnyRole(actor, allowedRoles) {
  return allowedRoles.some((role) => actor.roles.includes(role))
    ? null
    : NextResponse.json({ error: "Forbidden." }, { status: 403 });
}

export function makeParent(userId = null, email = null) {
  return {
    id: IDS.parent,
    father_name: "Parent",
    mother_name: null,
    primary_phone: "03000000000",
    secondary_phone: null,
    email,
    user_id: userId,
  };
}

export function makeTeacher(userId = null, email = null) {
  return {
    id: IDS.teacher,
    employee_number: "EMP-42",
    first_name: "Teacher",
    last_name: "Fixture",
    phone: "03000000001",
    email,
    user_id: userId,
  };
}

export function linkedAccountTables(userId, roleId, recordType) {
  const record =
    recordType === "parent"
      ? makeParent(userId, "old@example.com")
      : makeTeacher(userId, "old@example.com");
  return {
    [recordType === "parent" ? "parents" : "staff"]: [record],
    user_profiles: [
      {
        id: userId,
        full_name: recordType === "parent" ? "Parent" : "Teacher Fixture",
        email: "old@example.com",
        phone: "03000000000",
        is_active: true,
      },
    ],
    user_roles: [{ user_id: userId, role_id: roleId }],
  };
}
