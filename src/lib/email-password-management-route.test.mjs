import assert from "node:assert/strict";
import test from "node:test";
import { register } from "node:module";

register(
  new URL("./email-password-management-test-loader.mjs", import.meta.url),
  import.meta.url
);

const fixture = await import("./email-password-management-test-support.mjs");
const { GET, POST } = await import("../app/api/email-password-management/route.ts");
const {
  IDS,
  configureFixture,
  getFixture,
  linkedAccountTables,
  makeParent,
  makeTeacher,
} = fixture;

const secretPassword = "private-test-password";

function makeRequest(body) {
  return new Request("http://localhost:3000/api/email-password-management", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "http://localhost:3000",
    },
    body: JSON.stringify(body),
  });
}

function accountUser(id, email, password = "old-test-password") {
  return { id, email, password };
}

test("updates an existing linked parent Auth account without changing its links", async () => {
  configureFixture({
    tables: linkedAccountTables(IDS.parentUser, IDS.parentRole, "parent"),
    users: [accountUser(IDS.parentUser, "old@example.com")],
  });

  const response = await POST(
    makeRequest({
      recordType: "parent",
      recordId: IDS.parent,
      email: "new-parent@example.com",
      password: secretPassword,
    })
  );
  const body = await response.json();
  const state = getFixture();

  assert.equal(response.status, 200);
  assert.equal(body.status, "Active");
  assert.equal(body.password, undefined);
  assert.equal(state.tables.parents[0].user_id, IDS.parentUser);
  assert.equal(state.tables.parents[0].email, "new-parent@example.com");
  assert.equal(state.tables.user_profiles[0].email, "new-parent@example.com");
  assert.equal(state.users[0].id, IDS.parentUser);
  assert.equal(state.users[0].email, "new-parent@example.com");
  assert.equal(state.users[0].password, secretPassword);
});

test("updates an existing linked teacher Auth account and staff email", async () => {
  configureFixture({
    tables: linkedAccountTables(IDS.teacherUser, IDS.teacherRole, "teacher"),
    users: [accountUser(IDS.teacherUser, "old@example.com")],
  });

  const response = await POST(
    makeRequest({
      recordType: "teacher",
      recordId: IDS.teacher,
      email: "new-teacher@example.com",
      password: secretPassword,
    })
  );
  const body = await response.json();
  const state = getFixture();

  assert.equal(response.status, 200);
  assert.equal(body.status, "Active");
  assert.equal(state.tables.staff[0].user_id, IDS.teacherUser);
  assert.equal(state.tables.staff[0].email, "new-teacher@example.com");
  assert.equal(state.users[0].email, "new-teacher@example.com");
  assert.equal(state.users[0].password, secretPassword);
});

test("creates a parent Auth user, profile, role, and record link", async () => {
  configureFixture({ tables: { parents: [makeParent()] } });

  const response = await POST(
    makeRequest({
      recordType: "parent",
      recordId: IDS.parent,
      email: "new-parent@example.com",
      password: secretPassword,
    })
  );
  const body = await response.json();
  const state = getFixture();

  assert.equal(response.status, 200);
  assert.equal(body.status, "Active");
  assert.equal(state.users.length, 1);
  assert.equal(state.tables.parents[0].user_id, IDS.newUser);
  assert.equal(state.tables.user_profiles[0].id, IDS.newUser);
  assert.equal(state.tables.user_profiles[0].email, "new-parent@example.com");
  assert.deepEqual(state.tables.user_roles, [
    { user_id: IDS.newUser, role_id: IDS.parentRole },
  ]);
  assert.equal(state.users[0].password, secretPassword);
});

test("creates and correctly links a teacher Auth user", async () => {
  configureFixture({ tables: { staff: [makeTeacher()] } });

  const response = await POST(
    makeRequest({
      recordType: "teacher",
      recordId: IDS.teacher,
      email: "new-teacher@example.com",
      password: secretPassword,
    })
  );
  const body = await response.json();
  const state = getFixture();

  assert.equal(response.status, 200);
  assert.equal(body.status, "Active");
  assert.equal(state.tables.staff[0].user_id, IDS.newUser);
  assert.deepEqual(state.tables.user_roles, [
    { user_id: IDS.newUser, role_id: IDS.teacherRole },
  ]);
  assert.equal(state.users[0].email, "new-teacher@example.com");
});

test("lists parent and teacher identity details with Not Set, Active, and Error statuses", async () => {
  const inconsistentParentId = "12121212-1212-4212-8212-121212121212";
  configureFixture({
    tables: {
      parents: [
        makeParent(),
        {
          ...makeParent(IDS.parentUser, "linked-parent@example.com"),
          id: inconsistentParentId,
        },
      ],
      staff: [makeTeacher(IDS.teacherUser, "teacher@example.com")],
      user_profiles: [
        {
          id: IDS.parentUser,
          full_name: "Parent",
          email: "linked-parent@example.com",
          is_active: true,
        },
        {
          id: IDS.teacherUser,
          full_name: "Teacher Fixture",
          email: "teacher@example.com",
          is_active: true,
        },
      ],
      user_roles: [
        { user_id: IDS.parentUser, role_id: IDS.teacherRole },
        { user_id: IDS.teacherUser, role_id: IDS.teacherRole },
      ],
    },
    users: [
      accountUser(IDS.parentUser, "linked-parent@example.com"),
      accountUser(IDS.teacherUser, "teacher@example.com"),
    ],
  });

  const response = await GET();
  const body = await response.json();

  assert.equal(response.status, 200);
  const parentsById = new Map(
    body.parents.map((parent) => [parent.id, parent])
  );
  assert.equal(parentsById.get(IDS.parent).status, "Not Set");
  assert.equal(parentsById.get(inconsistentParentId).status, "Error");
  assert.match(parentsById.get(IDS.parent).identification.join(" "), /Parent ID:/);
  assert.equal(body.teachers[0].status, "Active");
  assert.equal(body.teachers[0].employeeNumber, "EMP-42");
  assert.equal(body.teachers[0].name, "Teacher Fixture");
});

test("rejects duplicate email ownership without linking or creating a user", async () => {
  configureFixture({
    tables: { parents: [makeParent()] },
    users: [accountUser(IDS.teacherUser, "taken@example.com")],
  });

  const response = await POST(
    makeRequest({
      recordType: "parent",
      recordId: IDS.parent,
      email: "TAKEN@example.com",
      password: secretPassword,
    })
  );
  const body = await response.json();
  const state = getFixture();

  assert.equal(response.status, 409);
  assert.equal(state.tables.parents[0].user_id, null);
  assert.equal(state.users.length, 1);
  assert.equal(state.calls.createUser.length, 0);
  assert.equal(body.password, undefined);
});

test("rejects duplicate email changes on an existing link without changing credentials", async () => {
  configureFixture({
    tables: linkedAccountTables(IDS.parentUser, IDS.parentRole, "parent"),
    users: [
      accountUser(IDS.parentUser, "old@example.com"),
      accountUser(IDS.teacherUser, "taken@example.com"),
    ],
  });

  const response = await POST(
    makeRequest({
      recordType: "parent",
      recordId: IDS.parent,
      email: "taken@example.com",
      password: secretPassword,
    })
  );
  const state = getFixture();

  assert.equal(response.status, 409);
  assert.equal(state.tables.parents[0].user_id, IDS.parentUser);
  assert.equal(state.tables.parents[0].email, "old@example.com");
  assert.equal(state.tables.user_profiles[0].email, "old@example.com");
  assert.equal(state.users[0].email, "old@example.com");
  assert.equal(state.users[0].password, "old-test-password");
});

test("denies unauthenticated access before reading or mutating account data", async () => {
  configureFixture({ authorized: false });

  const directoryResponse = await GET();
  const saveResponse = await POST(
    makeRequest({
      recordType: "parent",
      recordId: IDS.parent,
      email: "blocked@example.com",
      password: secretPassword,
    })
  );

  assert.equal(directoryResponse.status, 401);
  assert.equal(saveResponse.status, 401);
  assert.equal(getFixture().calls.createUser.length, 0);
  assert.equal(getFixture().calls.listUsers, 0);
});

test("denies an authenticated non-management role", async () => {
  configureFixture({ actorRoles: ["PARENT"] });

  const response = await POST(
    makeRequest({
      recordType: "parent",
      recordId: IDS.parent,
      email: "blocked@example.com",
      password: secretPassword,
    })
  );

  assert.equal(response.status, 403);
  assert.equal(getFixture().calls.createUser.length, 0);
  assert.equal(getFixture().calls.listUsers, 0);
});

test("never returns or logs the password when Auth rejects a credential", async () => {
  configureFixture({
    tables: { parents: [makeParent()] },
    creationError: {
      code: "auth_failure",
      message: secretPassword,
    },
  });
  const originalError = console.error;
  const logged = [];
  console.error = (...values) => logged.push(values.join(" "));

  try {
    const response = await POST(
      makeRequest({
        recordType: "parent",
        recordId: IDS.parent,
        email: "new-parent@example.com",
        password: secretPassword,
      })
    );
    const responseText = await response.text();

    assert.equal(response.status, 500);
    assert.equal(responseText.includes(secretPassword), false);
    assert.equal(logged.join(" ").includes(secretPassword), false);
  } finally {
    console.error = originalError;
  }
});
