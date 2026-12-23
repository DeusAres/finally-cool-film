//! `x^p` for one fixed exponent from a table: ~15x faster than libm's `pow` in wasm, within a few f64 roundings of it (not the same
//! bits). For bakes that evaluate a transfer curve at 10^5 points and round the result to f32.

/// Table segments per octave, as a power of two: a segment is at most 2^-7 of its value wide, so the series below stops at
/// 2^-48 (its sixth term).
const SEGMENT_BITS: u32 = 7;
/// The table covers [2^LOW, 1]; `powf` below.
const LOW: i64 = -12;

pub struct PowTable {
    p: f64,
    /// 1 / c and c^p at each segment's middle c.
    nodes: Vec<(f64, f64)>,
    /// Binomial series of (1 + r)^p from r^1 on.
    series: [f64; 5],
}

/// The bits of 2^LOW, in segments.
const FIRST: u64 = ((1023 + LOW) as u64) << SEGMENT_BITS;

impl PowTable {
    pub fn new(p: f64) -> Self {
        let mut series = [p; 5];
        for k in 1..5 {
            series[k] = series[k - 1] * (p - k as f64) / (k + 1) as f64;
        }
        let nodes = (0..((-LOW) as u64) << SEGMENT_BITS)
            .map(|i| {
                let c = Self::middle((FIRST + i) << (52 - SEGMENT_BITS));
                (1.0 / c, c.powf(p))
            })
            .collect();
        Self { p, nodes, series }
    }

    /// The middle of the segment that holds the f64 of these bits.
    fn middle(bits: u64) -> f64 {
        let shift = 52 - SEGMENT_BITS;
        f64::from_bits((bits >> shift << shift) | 1 << (shift - 1))
    }

    /// `x^p`, x >= 0.
    #[inline]
    pub fn get(&self, x: f64) -> f64 {
        let bits = x.to_bits();
        let i = (bits >> (52 - SEGMENT_BITS)).wrapping_sub(FIRST) as usize;
        let Some(&(inv, cp)) = self.nodes.get(i) else { return x.powf(self.p) };
        let r = (x - Self::middle(bits)) * inv;
        let [a, b, c, d, e] = self.series;
        cp + cp * (r * (a + r * (b + r * (c + r * (d + r * e)))))
    }
}

#[cfg(test)]
mod tests {
    use super::PowTable;

    #[test]
    fn within_a_few_roundings_of_powf() {
        for p in [2.4, 1.0 / 2.4] {
            let t = PowTable::new(p);
            let mut worst = 0.0f64;
            for i in 0..=200_000 {
                let x = i as f64 / 200_000.0;
                let (got, want) = (t.get(x), x.powf(p));
                worst = worst.max((got - want).abs() / want.max(1e-300));
            }
            assert!(worst < 1e-15, "x^{p}: relative error {worst:e}");
            assert_eq!(t.get(1.0), 1.0);
            assert_eq!(t.get(0.0), 0.0);
        }
    }
}
