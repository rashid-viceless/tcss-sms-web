import assert from "node:assert/strict";
import test from "node:test";

import {
  calculateAdmissionAge,
  isAdmissionStatus,
} from "./admission-management.ts";

test("admission status validation accepts only the database status values", () => {
  for (const status of ["enquiry", "approved", "admitted", "reject"]) {
    assert.equal(isAdmissionStatus(status), true);
  }

  for (const status of ["Enquiry", "rejected", "pending", "student"]) {
    assert.equal(isAdmissionStatus(status), false);
  }
});

test("admission age is calculated from date of birth without storing a value", () => {
  const today = new Date();
  const birthdayPassed =
    today.getMonth() > 5 ||
    (today.getMonth() === 5 && today.getDate() >= 15);
  const expectedAge = today.getFullYear() - 2010 - (birthdayPassed ? 0 : 1);

  assert.equal(calculateAdmissionAge("2010-06-15"), expectedAge);
  assert.equal(calculateAdmissionAge("not-a-date"), null);
});
