import {describe, expect, it} from 'vitest';
import {latexToMathExpression} from '../src/utils/latexToMath';
import {compileMathExpression} from '../src/utils/safeMathParser';

function evalExpr(expr: string, x = 0): number {
  const compiled = compileMathExpression(expr);
  expect(compiled.error).toBeNull();
  expect(compiled.evaluate).not.toBeNull();
  return compiled.evaluate!(x);
}

describe('safeMathParser & latexToMath', () => {
  it('tính chính xác số học, lũy thừa, nhân ngầm, hằng số pi/e, lượng giác, cot, log/ln, căn, trị tuyệt đối', () => {
    expect(evalExpr('2x + 3', 4)).toBeCloseTo(11);
    expect(evalExpr('-x^2', 3)).toBeCloseTo(-9);
    expect(evalExpr('2^3^2')).toBeCloseTo(512);
    expect(evalExpr('sin(pi/2)')).toBeCloseTo(1);
    expect(evalExpr('cos(0)')).toBeCloseTo(1);
    expect(evalExpr('cot(pi/4)')).toBeCloseTo(1);
    expect(evalExpr('ln(e)')).toBeCloseTo(1);
    expect(evalExpr('log(100)')).toBeCloseTo(2);
    expect(evalExpr('sqrt(9) + abs(-4)')).toBeCloseTo(7);
    expect(evalExpr('1/x', 0)).toBeNaN();
  });

  it('từ chối biểu thức độc hại hoặc cú pháp lỗi mà không dùng eval', () => {
    expect(compileMathExpression('alert(1)').evaluate).toBeNull();
    expect(compileMathExpression('process.exit(1)').evaluate).toBeNull();
    expect(compileMathExpression('constructor.constructor("return 1")()').evaluate).toBeNull();
    expect(compileMathExpression('sin(x').evaluate).toBeNull();
    expect(compileMathExpression('2 + ').evaluate).toBeNull();
    expect(compileMathExpression('').evaluate).toBeNull();
  });

  it('chuyển đổi LaTeX phân số, căn, trị tuyệt đối, mũ, hằng số và hàm lượng giác', () => {
    const frac = latexToMathExpression('\\frac{x^2 + 1}{2}');
    expect(frac.error).toBeNull();
    expect(frac.expr).not.toBeNull();
    expect(evalExpr(frac.expr!, 3)).toBeCloseTo(5);

    const root = latexToMathExpression('\\sqrt{x} + \\sqrt[3]{8}');
    expect(root.error).toBeNull();
    expect(root.expr).not.toBeNull();
    expect(evalExpr(root.expr!, 9)).toBeCloseTo(5);

    const abs = latexToMathExpression('|x - 5|');
    expect(abs.error).toBeNull();
    expect(abs.expr).not.toBeNull();
    expect(evalExpr(abs.expr!, 2)).toBeCloseTo(3);

    const trig = latexToMathExpression('\\sin(x) + \\cos(x) + \\pi');
    expect(trig.error).toBeNull();
    expect(trig.expr).not.toBeNull();
    expect(evalExpr(trig.expr!, 0)).toBeCloseTo(1 + Math.PI);

    const ln = latexToMathExpression('\\ln(e)');
    expect(ln.error).toBeNull();
    expect(ln.expr).not.toBeNull();
    expect(evalExpr(ln.expr!, 0)).toBeCloseTo(1);
  });

  // Bug #12: parseLetterRun greedily joins `sinxcosx` as `sin(x*cos*x)`
  it('BUG #12: tách đúng hàm ghép liên tiếp như sinxcosx thành sin(x)*cos(x)', () => {
    const res = latexToMathExpression('sinxcosx');
    expect(res.error).toBeNull();
    expect(res.expr).not.toBeNull();
    expect(evalExpr(res.expr!, Math.PI / 4)).toBeCloseTo(0.5);
  });

  // Bug #13: (-1)^(1/3) returns NaN with Math.pow
  it('BUG #13: tính đúng căn bậc lẻ của số âm như (-1)^(1/3)', () => {
    expect(evalExpr('(-1)^(1/3)')).toBeCloseTo(-1);
    expect(evalExpr('(-8)^(1/3)')).toBeCloseTo(-2);
  });
});
