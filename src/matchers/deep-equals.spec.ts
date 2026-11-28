import { describe, expect, it } from 'vitest';
import { expectAnsilessEqual } from '../../tests/ansiless.js';
import { containsObject } from './contains-object.js';
import type { SetPair } from './deep-equals.js';
import {
  deepEquals,
  findSetPairs,
  getExpectedSetDiff,
  setsEqual,
} from './deep-equals.js';
import { isString } from './is-string.js';
import { matches } from './matcher.js';

describe('deepEquals', () => {
  const passingMatcher = matches<any>(() => true);
  const failingMatcher = matches<any>(() => false, {
    toString: () => 'failing',
    getDiff: (actual) => ({
      actual: `actual-${actual}`,
      expected: `expected-diff-${actual}`,
    }),
  });

  it('should match primitives', () => {
    expect(deepEquals(1).matches(1)).toBeTruthy();
    expect(deepEquals(1).matches(2)).toBeFalsy();

    expect(deepEquals(1.0).matches(1.0)).toBeTruthy();
    expect(deepEquals(1.0).matches(1.1)).toBeFalsy();

    expect(deepEquals(true).matches(true)).toBeTruthy();
    expect(deepEquals(true).matches(false)).toBeFalsy();

    expect(deepEquals('a').matches('a')).toBeTruthy();
    expect(deepEquals('a').matches('b')).toBeFalsy();
  });

  it('should match arrays', () => {
    expect(deepEquals([1, 2, 3]).matches([1, 2, 3])).toBeTruthy();
    expect(deepEquals([1, 2, 3]).matches([1, 2, 4])).toBeFalsy();
    expect(deepEquals([1, 2, 3]).matches([2, 3])).toBeFalsy();
  });

  it('should match objects', () => {
    expect(deepEquals({ foo: 'bar' }).matches({ foo: 'bar' })).toBeTruthy();
    expect(deepEquals({ foo: 'bar' }).matches({ foo: 'baz' })).toBeFalsy();
    expect(deepEquals({ foo: 'bar' }).matches({})).toBeFalsy();
    expect(deepEquals({}).matches({ foo: 'bar' })).toBeFalsy();
  });

  it('should match arrays with objects', () => {
    expect(
      deepEquals([{ foo: 1 }, { foo: 2 }]).matches([{ foo: 1 }, { foo: 2 }]),
    ).toBeTruthy();
    expect(
      deepEquals([{ foo: 1 }, { foo: 2 }]).matches([{ foo: 1 }, { foo: 3 }]),
    ).toBeFalsy();
  });

  it('should match nested objects', () => {
    expect(
      deepEquals({ foo: { bar: 'baz' } }).matches({ foo: { bar: 'baz' } }),
    ).toBeTruthy();
    expect(
      deepEquals({ foo: { bar: 'baz' } }).matches({ foo: { bar: 'boo' } }),
    ).toBeFalsy();
  });

  it('should match root nested matcher', () => {
    expect(deepEquals(passingMatcher).matches('foo')).toBeTruthy();
    expect(deepEquals(failingMatcher).matches('foo')).toBeFalsy();
  });

  it('should match objects with nested matchers', () => {
    expect(
      deepEquals({ foo: passingMatcher }).matches({ foo: 'bar' }),
    ).toBeTruthy();
    expect(
      deepEquals({ foo: failingMatcher }).matches({ foo: 'bar' }),
    ).toBeFalsy();
    expect(
      deepEquals({ foo: passingMatcher, missing: 1 }).matches({ foo: 'bar' }),
    ).toBeFalsy();
    expect(
      deepEquals({ foo: passingMatcher }).matches({ foo: 'bar', extra: 1 }),
    ).toBeFalsy();

    expect(
      deepEquals({ foo: 1, bar: { baz: passingMatcher } }).matches({
        foo: 1,
        bar: { baz: 2 },
      }),
    ).toBeTruthy();
    expect(
      deepEquals({ foo: 1, bar: { baz: failingMatcher } }).matches({
        foo: 1,
        bar: { baz: 2 },
      }),
    ).toBeFalsy();
  });

  it('should match arrays with matchers', () => {
    expect(
      deepEquals(['foo', passingMatcher, 'baz']).matches(['foo', 'bar', 'baz']),
    ).toBeTruthy();
    expect(
      deepEquals(['foo', failingMatcher, 'baz']).matches(['foo', 'bar', 'baz']),
    ).toBeFalsy();
  });

  it('should match Maps with matchers', () => {
    expect(
      deepEquals(
        new Map([
          ['foo', passingMatcher],
          ['baz', 'baz'],
        ]),
      ).matches(
        new Map([
          ['foo', 'bar'],
          ['baz', 'baz'],
        ]),
      ),
    ).toBeTruthy();

    expect(
      deepEquals(
        new Map([
          ['foo', failingMatcher],
          ['baz', 'baz'],
        ]),
      ).matches(
        new Map([
          ['foo', 'bar'],
          ['baz', 'baz'],
        ]),
      ),
    ).toBeFalsy();
  });

  describe('Sets', () => {
    describe('findSetPairs', () => {
      it('should find pairs in any order', () => {
        expect(
          findSetPairs({
            expected: new Set([1, 2, 3]),
            actual: new Set([3, 1, 2]),
            isEqual: Object.is,
          }),
        ).toEqual<SetPair[]>([
          { expected: 1, actual: { value: 1, missing: false } },
          { expected: 2, actual: { value: 2, missing: false } },
          { expected: 3, actual: { value: 3, missing: false } },
        ]);
      });

      it('should find falsy values', () => {
        expect(
          findSetPairs({
            expected: new Set([false, null, undefined, 0, '']),
            actual: new Set([false, null, undefined, 0, '']),
            isEqual: Object.is,
          }),
        ).toEqual<SetPair[]>([
          { expected: false, actual: { missing: false, value: false } },
          { expected: null, actual: { missing: false, value: null } },
          { expected: undefined, actual: { missing: false, value: undefined } },
          { expected: 0, actual: { missing: false, value: 0 } },
          { expected: '', actual: { missing: false, value: '' } },
        ]);
      });

      it('should not return extra values', () => {
        expect(
          findSetPairs({
            expected: new Set([1]),
            actual: new Set([3, 1, 2]),
            isEqual: Object.is,
          }),
        ).toEqual<SetPair[]>([
          { expected: 1, actual: { value: 1, missing: false } },
        ]);
      });

      it('should preserve insertion order', () => {
        expect(
          findSetPairs({
            expected: new Set([1, 2, 3]),
            actual: new Set([3, 1, 2]),
            isEqual: () => true,
          }),
        ).toEqual<SetPair[]>([
          { expected: 1, actual: { value: 3, missing: false } },
          { expected: 2, actual: { value: 1, missing: false } },
          { expected: 3, actual: { value: 2, missing: false } },
        ]);
      });

      it('should return unmatched pairs because of equality', () => {
        expect(
          findSetPairs({
            expected: new Set([1, 2, 3]),
            actual: new Set([3, 1, 2]),
            isEqual: () => false,
          }),
        ).toEqual<SetPair[]>([
          { expected: 1, actual: { missing: true } },
          { expected: 2, actual: { missing: true } },
          { expected: 3, actual: { missing: true } },
        ]);
      });

      it('should return unmatched pairs because of missing values', () => {
        expect(
          findSetPairs({
            expected: new Set([1, 2, 3]),
            actual: new Set([]),
            isEqual: () => true,
          }),
        ).toEqual<SetPair[]>([
          { expected: 1, actual: { missing: true } },
          { expected: 2, actual: { missing: true } },
          { expected: 3, actual: { missing: true } },
        ]);
      });
    });

    describe('setsEqual', () => {
      it('should compare sets', () => {
        expect(setsEqual(new Set([1, 2]), new Set([2, 1]), Object.is)).toBe(
          true,
        );
        expect(setsEqual(new Set([1, 2]), new Set([1, 3]), Object.is)).toBe(
          false,
        );
      });

      it('should not match sets with different sizes', () => {
        expect(setsEqual(new Set([1]), new Set([1, 2]), Object.is)).toBe(false);
        expect(setsEqual(new Set([1, 2]), new Set([1]), Object.is)).toBe(false);
      });

      it('should handle undefined values', () => {
        expect(
          setsEqual(new Set([undefined]), new Set([undefined]), Object.is),
        ).toBeTruthy();
        expect(
          setsEqual(new Set([1]), new Set([undefined]), Object.is),
        ).toBeFalsy();
      });
    });

    describe('getExpectedSetDiff', () => {
      it('should return actual matching values', () => {
        expect(
          getExpectedSetDiff({
            actual: new Set(['actual']),
            expected: new Set(['actual']),
            isEqual: Object.is,
          }),
        ).toEqual(new Set(['actual']));
      });

      it('should return expected non-matching values', () => {
        expect(
          getExpectedSetDiff({
            actual: new Set(['actual']),
            expected: new Set(['expected']),
            isEqual: Object.is,
          }),
        ).toEqual(new Set(['expected']));
      });

      it('should return actual values when matched by matcher', () => {
        expect(
          getExpectedSetDiff({
            actual: new Set(['actual']),
            expected: new Set([passingMatcher]),
            isEqual: Object.is,
          }),
        ).toEqual(new Set(['actual']));
      });

      it('should return printed non-matching expected matchers', () => {
        expect(
          getExpectedSetDiff({
            actual: new Set(['actual']),
            expected: new Set([failingMatcher]),
            isEqual: Object.is,
          }),
        ).toEqual(new Set(['failing']));

        expect(
          getExpectedSetDiff({
            actual: new Set([{ bar: 'actual' }]),
            expected: new Set([{ bar: failingMatcher }]),
            isEqual: Object.is,
          }),
        ).toEqual(new Set([{ bar: 'failing' }]));
      });

      it('should handle undefined values', () => {
        expect(
          getExpectedSetDiff({
            actual: new Set([undefined]),
            expected: new Set([undefined]),
            isEqual: Object.is,
          }),
        ).toEqual(new Set([undefined]));

        expect(
          getExpectedSetDiff({
            actual: new Set([1]),
            expected: new Set([undefined]),
            isEqual: Object.is,
          }),
        ).toEqual(new Set([undefined]));
      });
    });

    it('should match sets', () => {
      expect(
        deepEquals(new Set([1, 2, 3])).matches(new Set([1, 2, 3])),
      ).toBeTruthy();
      expect(
        deepEquals(new Set([1, 2, 3])).matches(new Set([2, 3])),
      ).toBeFalsy();
      expect(
        deepEquals(new Set([1, 2, 3])).matches(new Set([1, 2, 4])),
      ).toBeFalsy();
    });

    it('should match sets with matchers', () => {
      expect(
        deepEquals(new Set([1, passingMatcher])).matches(new Set([2, 1])),
      ).toBeTruthy();

      const anotherPassingMatcher = matches(() => true);
      expect(
        deepEquals(new Set([passingMatcher, anotherPassingMatcher])).matches(
          new Set([1, 2]),
        ),
      ).toBeTruthy();

      expect(
        deepEquals(new Set([passingMatcher, anotherPassingMatcher])).matches(
          new Set([1, 2, 3]),
        ),
      ).toBeFalsy();

      expect(
        deepEquals(new Set([passingMatcher])).matches(new Set([1, 2])),
      ).toBeFalsy();

      expect(
        deepEquals(new Set([failingMatcher, 2])).matches(new Set([1, 2])),
      ).toBeFalsy();
    });

    it('should not match non-sets', () => {
      expect(deepEquals(new Set([1])).matches([1])).toBeFalsy();
      expect(deepEquals([1]).matches(new Set([1]))).toBeFalsy();

      expect(deepEquals(new Set([1])).getDiff([1])).toEqual({
        actual: [1],
        expected: new Set([1]),
      });
      expect(deepEquals([1]).getDiff(new Set([1]))).toEqual({
        actual: new Set([1]),
        expected: [1],
      });
    });

    it('should return diff for Sets with matchers', () => {
      expect(
        deepEquals(new Set([failingMatcher])).getDiff(
          new Set(['actual', 'extra']),
        ),
      ).toEqual({
        actual: new Set(['actual', 'extra']),
        expected: new Set(['failing']),
      });

      expect(
        deepEquals(new Set([{ bar: failingMatcher }])).getDiff(
          new Set([{ bar: 'actual' }]),
        ),
      ).toEqual({
        actual: new Set([{ bar: 'actual' }]),
        expected: new Set([{ bar: 'failing' }]),
      });

      expect(
        deepEquals(new Set([passingMatcher, failingMatcher])).getDiff(
          new Set(['foo', 'bar']),
        ),
      ).toEqual({
        actual: new Set(['foo', 'bar']),
        expected: new Set(['foo', 'failing']),
      });
    });

    it('should return diff between sets and non-sets', () => {
      expect(
        deepEquals({ foo: new Set([failingMatcher]) }).getDiff(42),
      ).toEqual({
        actual: 42,
        expected: { foo: new Set(['failing']) },
      });

      expect(
        deepEquals({ foo: new Set([failingMatcher]) }).getDiff({}),
      ).toEqual({
        actual: {},
        expected: { foo: new Set(['failing']) },
      });

      expect(
        deepEquals({ foo: new Set([{ bar: failingMatcher }]) }).getDiff({}),
      ).toEqual({
        actual: {},
        expected: { foo: new Set([{ bar: 'failing' }]) },
      });
    });
  });

  it('should not match objects with missing optional keys', () => {
    expect(deepEquals({}).matches({ key: undefined })).toBeFalsy();
    expect(deepEquals({ key: undefined }).matches({})).toBeFalsy();
  });

  it('should match objects with symbol keys', () => {
    const foo = Symbol('foo');

    expect(deepEquals({ [foo]: true }).matches({ [foo]: true })).toBeTruthy();
    expect(deepEquals({ [foo]: true }).matches({ [foo]: false })).toBeFalsy();

    expect(deepEquals({ [foo]: true }).matches({})).toBeFalsy();
    expect(deepEquals({}).matches({ [foo]: false })).toBeFalsy();
  });

  it('should match objects with symbol keys and nested matchers', () => {
    const foo = Symbol('foo');

    expect(
      deepEquals({ [foo]: passingMatcher }).matches({ [foo]: true }),
    ).toBeTruthy();
    expect(
      deepEquals({ [foo]: failingMatcher }).matches({ [foo]: false }),
    ).toBeFalsy();
  });

  it('should match instances of the same class', () => {
    class Foo {
      bar = 42;
    }

    expect(deepEquals(new Foo()).matches(new Foo())).toBeTruthy();
  });

  it('should not match objects with different prototypes', () => {
    class Foo {
      bar = 42;
    }

    class Bar {
      bar = 42;
    }

    expect(deepEquals(new Foo()).matches(new Bar())).toBeFalsy();
    expect(deepEquals(new Foo()).matches({ bar: 42 })).toBeFalsy();
  });

  it('should match maps', () => {
    expect(
      deepEquals(new Map([[1, 2]])).matches(new Map([[1, 2]])),
    ).toBeTruthy();
    expect(
      deepEquals(new Map([[1, 2]])).matches(new Map([[1, 3]])),
    ).toBeFalsy();
    expect(deepEquals(new Map([[1, 2]])).matches(new Map([]))).toBeFalsy();
  });

  it('should match dates', () => {
    expect(deepEquals(new Date(1000)).matches(new Date(1000))).toBeTruthy();
    expect(deepEquals(new Date(1000)).matches(new Date(1001))).toBeFalsy();
  });

  it('should match buffers', () => {
    expect(
      deepEquals(Buffer.from('abc')).matches(Buffer.from('abc')),
    ).toBeTruthy();
    expect(
      deepEquals(Buffer.from('abc')).matches(Buffer.from('abd')),
    ).toBeFalsy();
  });

  it('should not match arrays with missing indices', () => {
    expect(deepEquals([1, 2, 3]).matches([1, undefined, 3])).toBeFalsy();
    expect(deepEquals([1, undefined, 3]).matches([1, 2, 3])).toBeFalsy();
  });

  it('should not match sparse arrays with missing indices', () => {
    const a = [1, 2, 3];
    const b = [1];
    b[2] = 3;

    expect(deepEquals(a).matches(b)).toBeFalsy();
    expect(deepEquals(b).matches(a)).toBeFalsy();
  });

  describe('non-strict', () => {
    const options = { strict: false };

    it('should match primitives', () => {
      expect(deepEquals(1, options).matches(1)).toBeTruthy();
      expect(deepEquals(1, options).matches(2)).toBeFalsy();

      expect(deepEquals(1.0, options).matches(1.0)).toBeTruthy();
      expect(deepEquals(1.0, options).matches(1.1)).toBeFalsy();

      expect(deepEquals(true, options).matches(true)).toBeTruthy();
      expect(deepEquals(true, options).matches(false)).toBeFalsy();

      expect(deepEquals('a', options).matches('a')).toBeTruthy();
      expect(deepEquals('a', options).matches('b')).toBeFalsy();
    });

    it('should match arrays', () => {
      expect(deepEquals([1, 2, 3], options).matches([1, 2, 3])).toBeTruthy();
      expect(deepEquals([1, 2, 3], options).matches([1, 2, 4])).toBeFalsy();
      expect(deepEquals([1, 2, 3], options).matches([2, 3])).toBeFalsy();
    });

    it('should match objects', () => {
      expect(
        deepEquals({ foo: 'bar' }, options).matches({ foo: 'bar' }),
      ).toBeTruthy();
      expect(
        deepEquals({ foo: 'bar' }, options).matches({ foo: 'baz' }),
      ).toBeFalsy();
      expect(deepEquals({ foo: 'bar' }, options).matches({})).toBeFalsy();
      expect(deepEquals({}, options).matches({ foo: 'bar' })).toBeFalsy();
    });

    it('should match maps and sets', () => {
      expect(
        deepEquals(new Map([[1, 2]]), options).matches(new Map([[1, 2]])),
      ).toBeTruthy();
      expect(
        deepEquals(new Map([[1, 2]]), options).matches(new Map([[1, 3]])),
      ).toBeFalsy();
      expect(
        deepEquals(new Set([1, 2]), options).matches(new Set([1, 2])),
      ).toBeTruthy();
      expect(
        deepEquals(new Set([1, 2]), options).matches(new Set([1, 3])),
      ).toBeFalsy();
    });

    it('should match built-in objects', () => {
      expect(
        deepEquals(new Date(1000), options).matches(new Date(1000)),
      ).toBeTruthy();
      expect(
        deepEquals(new Date(1000), options).matches(new Date(1001)),
      ).toBeFalsy();
      expect(
        deepEquals(Buffer.from('abc'), options).matches(Buffer.from('abc')),
      ).toBeTruthy();
      expect(
        deepEquals(Buffer.from('abc'), options).matches(Buffer.from('abd')),
      ).toBeFalsy();
      expect(deepEquals(/foo/, options).matches(/foo/)).toBeTruthy();
      expect(deepEquals(/foo/, options).matches(/bar/)).toBeFalsy();
    });

    it('should match arrays with objects', () => {
      expect(
        deepEquals([{ foo: 1 }, { foo: 2 }], options).matches([
          { foo: 1 },
          { foo: 2 },
        ]),
      ).toBeTruthy();
      expect(
        deepEquals([{ foo: 1 }, { foo: 2 }], options).matches([
          { foo: 1 },
          { foo: 3 },
        ]),
      ).toBeFalsy();
    });

    it('should match objects with missing optional keys', () => {
      expect(deepEquals({}, options).matches({ key: undefined })).toBeTruthy();
      expect(deepEquals({ key: undefined }, options).matches({})).toBeTruthy();
    });

    it('should match nested objects with missing optional keys', () => {
      expect(
        deepEquals({ foo: { bar: 42 } }, options).matches({
          foo: { bar: 42, baz: undefined },
        }),
      ).toBeTruthy();

      expect(
        deepEquals({ foo: { bar: 42, baz: undefined } }, options).matches({
          foo: { bar: 42 },
        }),
      ).toBeTruthy();
    });

    it('should match nested optional keys in Maps and Sets', () => {
      expect(
        deepEquals(new Map([[1, { foo: 1 }]]), options).matches(
          new Map([[1, { foo: 1, bar: undefined }]]),
        ),
      ).toBeTruthy();

      expect(
        deepEquals(new Set([{ foo: 1 }]), options).matches(
          new Set([{ foo: 1, bar: undefined }]),
        ),
      ).toBeTruthy();
    });

    it('should match non-enumerable properties', () => {
      const visible = Symbol('visible');
      const hidden = Symbol('hidden');

      const expected = { foo: 1, [visible]: 2 };
      Object.defineProperties(expected, {
        bar: { value: 'expected', enumerable: false },
        [hidden]: { value: 'expected', enumerable: false },
      });

      const actual = { foo: 1, [visible]: 2 };
      Object.defineProperties(actual, {
        baz: { value: 'actual', enumerable: false },
        [hidden]: { value: 'actual', enumerable: false },
      });

      expect(deepEquals(expected, options).matches(actual)).toBeTruthy();
      expect(deepEquals(expected, options).matches({ foo: 1 })).toBeFalsy();
      expect(
        deepEquals(expected, options).matches({ foo: 1, [visible]: 2, bar: 3 }),
      ).toBeFalsy();
    });

    it('should match instances of the same class', () => {
      class Foo {
        bar = 42;
      }

      expect(deepEquals(new Foo(), options).matches(new Foo())).toBeTruthy();
    });

    it('should match objects with different prototypes', () => {
      class Foo {
        bar = 42;
      }

      class Bar {
        bar = 42;
      }

      expect(deepEquals(new Foo(), options).matches(new Bar())).toBeTruthy();
      expect(deepEquals(new Foo(), options).matches({ bar: 42 })).toBeTruthy();
    });

    it('should not match arrays with missing indices', () => {
      expect(
        deepEquals([1, 2, 3], options).matches([1, undefined, 3]),
      ).toBeFalsy();
      expect(
        deepEquals([1, undefined, 3], options).matches([1, 2, 3]),
      ).toBeFalsy();
    });

    it('should not match sparse arrays with missing indices', () => {
      const a = [1, 2, 3];
      const b = [1];
      b[2] = 3;

      expect(deepEquals(a, options).matches(b)).toBeFalsy();
      expect(deepEquals(b, options).matches(a)).toBeFalsy();
    });
  });

  it('should pretty print', () => {
    expectAnsilessEqual(deepEquals(23).toString(), '23');
    expectAnsilessEqual(
      deepEquals({ foo: { bar: [1, 2, 3] } }).toString(),
      '{"foo": {"bar": [1, 2, 3]}}',
    );
    expectAnsilessEqual(
      deepEquals({
        foo: matches(() => false, {
          toString: () => 'something',
        }),
      }).toString(),
      '{"foo": "something"}',
    );
  });

  describe('diff', () => {
    it('should return diff for primitives', () => {
      expect(deepEquals(42).getDiff(23)).toEqual({
        expected: 42,
        actual: 23,
      });

      expect(deepEquals('expected').getDiff('actual')).toEqual({
        expected: 'expected',
        actual: 'actual',
      });
    });

    it('should return diff for arrays of primitives', () => {
      expect(deepEquals(['expected', 'missing']).getDiff(['actual'])).toEqual({
        actual: ['actual'],
        expected: ['expected', 'missing'],
      });

      expect(deepEquals(['expected']).getDiff(['actual', 'extra'])).toEqual({
        actual: ['actual', 'extra'],
        expected: ['expected'],
      });
    });

    it('should return diff for objects with primitives', () => {
      expect(
        deepEquals({ foo: 'expected', missing: 42 }).getDiff({
          foo: 'actual',
          extra: 42,
        }),
      ).toEqual({
        actual: { foo: 'actual', extra: 42 },
        expected: { foo: 'expected', missing: 42 },
      });
    });

    it('should return diff for Maps with primitives', () => {
      expect(
        deepEquals(
          new Map([
            ['equal', 1],
            ['missing', 42],
          ]),
        ).getDiff(
          new Map([
            ['equal', 1],
            ['extra', 42],
          ]),
        ),
      ).toEqual({
        actual: new Map([
          ['equal', 1],
          ['extra', 42],
        ]),
        expected: new Map([
          ['equal', 1],
          ['missing', 42],
        ]),
      });
    });

    it('should return diff for root matcher', () => {
      expect(deepEquals(failingMatcher).getDiff('actual')).toEqual({
        expected: 'expected-diff-actual',
        actual: 'actual-actual',
      });

      expect(deepEquals(passingMatcher).getDiff('actual')).toEqual({
        expected: 'actual',
        actual: 'actual',
      });
    });

    it('should return diff for arrays with matchers', () => {
      expect(
        deepEquals([
          'equal-primitive',
          'expected-primitive',
          passingMatcher,
          failingMatcher,
          'missing',
          failingMatcher,
        ]).getDiff([
          'equal-primitive',
          'actual-primitive',
          'expected',
          'actual',
        ]),
      ).toEqual({
        expected: [
          'equal-primitive',
          'expected-primitive',
          'expected',
          'expected-diff-actual',
          'missing',
          'expected-diff-undefined',
        ],
        actual: [
          'equal-primitive',
          'actual-primitive',
          'expected',
          'actual-actual',
          undefined,
          'actual-undefined',
        ],
      });
    });

    it('should return diff for objects with matchers', () => {
      expect(
        deepEquals({
          equalPrimitive: 'foo',
          expectedPrimitive: 'bar',
          equal: passingMatcher,
          expected: failingMatcher,
          missing: 2,
        }).getDiff({
          equalPrimitive: 'foo',
          expectedPrimitive: 'bar',
          equal: 'expected',
          expected: 'actual',
          extra: 2,
        }),
      ).toEqual({
        expected: {
          equalPrimitive: 'foo',
          expectedPrimitive: 'bar',
          equal: 'expected',
          expected: 'expected-diff-actual',
          missing: 2,
        },
        actual: {
          equalPrimitive: 'foo',
          expectedPrimitive: 'bar',
          equal: 'expected',
          expected: 'actual-actual',
          extra: 2,
        },
      });
    });

    it('should return diff for Maps with matchers', () => {
      expect(
        deepEquals(
          new Map([
            ['equalPrimitive', 'equal'],
            ['expectedPrimitive', 'expected'],
            ['equal', passingMatcher],
            ['expected', failingMatcher],
            ['missing', 'missing'],
          ]),
        ).getDiff(
          new Map([
            ['equalPrimitive', 'equal'],
            ['expectedPrimitive', 'actual'],
            ['equal', 'expected'],
            ['expected', 'actual'],
            ['extra', 'extra'],
          ]),
        ),
      ).toEqual({
        actual: new Map([
          ['equalPrimitive', 'equal'],
          ['expectedPrimitive', 'actual'],
          ['equal', 'expected'],
          ['expected', 'actual-actual'],
          ['extra', 'extra'],
        ]),
        expected: new Map([
          ['equalPrimitive', 'equal'],
          ['expectedPrimitive', 'expected'],
          ['equal', 'expected'],
          ['expected', 'expected-diff-actual'],
          ['missing', 'missing'],
        ]),
      });
    });

    it('should return diff for nested matchers', () => {
      expect(
        deepEquals({ foo: { bar: failingMatcher } }).getDiff({
          foo: { bar: 'actual' },
        }),
      ).toEqual({
        actual: { foo: { bar: 'actual-actual' } },
        expected: { foo: { bar: 'expected-diff-actual' } },
      });

      expect(
        deepEquals({ foo: [failingMatcher] }).getDiff({ foo: ['actual'] }),
      ).toEqual({
        actual: { foo: ['actual-actual'] },
        expected: { foo: ['expected-diff-actual'] },
      });

      expect(
        deepEquals(
          new Map([['foo', new Map([['bar', failingMatcher]])]]),
        ).getDiff(new Map([['foo', new Map([['bar', 'actual']])]])),
      ).toEqual({
        actual: new Map([['foo', new Map([['bar', 'actual-actual']])]]),
        expected: new Map([
          ['foo', new Map([['bar', 'expected-diff-actual']])],
        ]),
      });

      const foo = Symbol('foo');

      expect(
        deepEquals({ [foo]: failingMatcher }).getDiff({ [foo]: 'actual' }),
      ).toEqual({
        actual: { [foo]: 'actual-actual' },
        expected: { [foo]: 'expected-diff-actual' },
      });
    });

    it('should return diff for nested matchers when the actual value is missing', () => {
      expect(deepEquals({ foo: { bar: failingMatcher } }).getDiff({})).toEqual({
        actual: {},
        expected: { foo: { bar: 'expected-diff-undefined' } },
      });
    });

    it('should return diff when the actual value is null or undefined', () => {
      expect(deepEquals({ foo: 'bar' }).getDiff(null)).toEqual({
        actual: null,
        expected: { foo: 'bar' },
      });

      expect(deepEquals({ foo: 'bar' }).getDiff(undefined)).toEqual({
        actual: undefined,
        expected: { foo: 'bar' },
      });
    });

    it('should handle undefined keys', () => {
      expect(
        deepEquals(new Map([[undefined, 'expected']])).getDiff(
          new Map([[undefined, 'actual']]),
        ),
      ).toEqual({
        actual: new Map([[undefined, 'actual']]),
        expected: new Map([[undefined, 'expected']]),
      });

      expect(
        deepEquals(new Map([[undefined, failingMatcher]])).getDiff(
          new Map([[undefined, 'actual']]),
        ),
      ).toEqual({
        actual: new Map([[undefined, 'actual-actual']]),
        expected: new Map([[undefined, 'expected-diff-actual']]),
      });
    });

    it('should return diff without undefined keys when non-strict', () => {
      expect(
        deepEquals({ foo: 1 }, { strict: false }).getDiff({
          foo: 2,
          bar: undefined,
        }),
      ).toEqual({
        actual: { foo: 2 },
        expected: { foo: 1 },
      });
    });

    it('should return diff for matched matchers with an undefined actual value', () => {
      expect(
        deepEquals([passingMatcher, 'expected']).getDiff([undefined, 'actual']),
      ).toEqual({
        actual: [undefined, 'actual'],
        expected: [undefined, 'expected'],
      });

      expect(deepEquals(passingMatcher).getDiff(undefined)).toEqual({
        actual: undefined,
        expected: undefined,
      });

      expect(
        deepEquals({ foo: passingMatcher, bar: 'expected' }).getDiff({
          foo: undefined,
          bar: 'actual',
        }),
      ).toEqual({
        actual: { foo: undefined, bar: 'actual' },
        expected: { foo: undefined, bar: 'expected' },
      });

      expect(
        deepEquals(
          new Map([
            ['foo', passingMatcher],
            ['bar', 'expected'],
          ]),
        ).getDiff(
          new Map([
            ['foo', undefined],
            ['bar', 'actual'],
          ]),
        ),
      ).toEqual({
        actual: new Map([
          ['foo', undefined],
          ['bar', 'actual'],
        ]),
        expected: new Map([
          ['foo', undefined],
          ['bar', 'expected'],
        ]),
      });

      expect(
        deepEquals(new Set([passingMatcher, 'expected'])).getDiff(
          new Set(['actual']),
        ),
      ).toEqual({
        actual: new Set(['actual']),
        expected: new Set(['actual', 'expected']),
      });

      expect(
        deepEquals(new Set([passingMatcher, 'expected'])).getDiff(
          new Set([undefined]),
        ),
      ).toEqual({
        actual: new Set([undefined]),
        expected: new Set([undefined, 'expected']),
      });
    });

    it('should return diff for a nested matcher when the actual parent is a primitive', () => {
      expect(deepEquals({ foo: failingMatcher }).getDiff('actual')).toEqual({
        actual: 'actual',
        expected: { foo: 'expected-diff-undefined' },
      });
    });
  });

  it('e2e', () => {
    expect(
      deepEquals({ foo: { bar: isString('bar') } }).matches({
        foo: { bar: 'foobar' },
      }),
    ).toBeTruthy();

    expect(
      deepEquals({ foo: { bar: isString('baz') } }).getDiff({
        foo: { bar: 'foobar' },
      }),
    ).toEqual({
      expected: { foo: { bar: 'Matcher<string>(baz)' } },
      actual: { foo: { bar: 'foobar' } },
    });

    expect(
      deepEquals([containsObject({ foo: 42 })]).getDiff([
        { foo: 1, extra: 'stuff' },
        { foo: 2, extra: 'stuff' },
      ]),
    ).toEqual({
      expected: [{ foo: 42 }],
      actual: [{ foo: 1 }, { foo: 2, extra: 'stuff' }],
    });
  });
});
