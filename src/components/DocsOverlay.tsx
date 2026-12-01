import React, { useEffect, useMemo } from "react";
import { X, ArrowLeft } from "lucide-react";
import { renderAllDocFigures } from "../utils/docFigures";
import { PolhodeLogo } from "./PolhodeLogo";

interface DocsOverlayProps {
  isDark: boolean;
  onClose: () => void;
}

export const DocsOverlay: React.FC<DocsOverlayProps> = ({ isDark, onClose }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Render crisp figures directly from the Polhode Studio 3D engine (theme-synced!)
  const figs = useMemo(() => renderAllDocFigures(isDark), [isDark]);

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="docs-overlay" role="dialog" aria-modal="true" aria-label="Polhode Studio Documentation">
      {/* Sticky Header */}
      <header className="docs-header">
        <div className="docs-header-left">
          <PolhodeLogo size={26} />
          <div>
            <div className="docs-title">Polhodes &amp; Herpolhodes — Theory &amp; Mathematical Reference</div>
            <div className="docs-subtitle">Spacecraft Attitude Dynamics • Torque-Free Rigid Body Motion</div>
          </div>
        </div>

        <nav className="docs-nav" aria-label="Documentation Sections">
          <button type="button" onClick={() => scrollToSection("sec-euler")}>1. Euler&apos;s Eqs</button>
          <button type="button" onClick={() => scrollToSection("sec-integrals")}>2. First Integrals</button>
          <button type="button" onClick={() => scrollToSection("sec-poinsot")}>3. Polhodes &amp; Herpolhodes</button>
          <button type="button" onClick={() => scrollToSection("sec-compute")}>4. Computation</button>
          <button type="button" onClick={() => scrollToSection("sec-stability")}>5. Stability &amp; Dissipation</button>
        </nav>

        <button type="button" className="btn btn-primary" onClick={onClose}>
          <ArrowLeft size={14} />
          Back to Simulator
          <X size={14} style={{ marginLeft: 2 }} />
        </button>
      </header>

      {/* Scrollable Content */}
      <div className="docs-scroll">
        <article className="docs-container">
          {/* Hero Intro */}
          <div className="docs-hero">
            <span className="docs-eyebrow">MSc Spacecraft Attitude Dynamics</span>
            <h1>Geometric Analysis of Torque-Free Rigid Spacecraft Motion</h1>
            <p>
              In the absence of external torques, a rigid spacecraft executes a rich, purely geometric rotational
              motion governed by two conserved quantities—rotational kinetic energy and angular momentum. The resulting
              curves—<strong>polhodes</strong> in the body frame and <strong>herpolhodes</strong> in the inertial
              frame—explain principal-axis stability, the Dzhanibekov (tennis-racket) flip, and the{" "}
              <em>Explorer 1</em> Major-Axis Rule.
            </p>
          </div>

          {/* SECTION 1: Euler's Equations */}
          <section id="sec-euler" className="docs-section">
            <h2>1. Reference Frames &amp; Euler&apos;s Torque-Free Equations</h2>
            <p>
              Consider a rigid spacecraft with center of mass at the origin of a body-fixed principal reference frame{" "}
              <math><mrow><mo>(</mo><msub><mi>X</mi><mi>b</mi></msub><mo>,</mo><msub><mi>Y</mi><mi>b</mi></msub><mo>,</mo><msub><mi>Z</mi><mi>b</mi></msub><mo>)</mo></mrow></math>.
              In principal axes, the inertia tensor is diagonal:
            </p>
            <div className="docs-eq">
              <math display="block">
                <mrow>
                  <mi mathvariant="bold">I</mi>
                  <mo>=</mo>
                  <mi>diag</mi>
                  <mo>(</mo><mi>A</mi><mo>,</mo><mi>B</mi><mo>,</mo><mi>C</mi><mo>)</mo>
                  <mo>,</mo>
                  <mspace width="1.5em" />
                  <mn>0</mn><mo>&lt;</mo><mi>A</mi><mo>&lt;</mo><mi>B</mi><mo>&lt;</mo><mi>C</mi>
                </mrow>
              </math>
            </div>
            <p>
              where <math><mi>A</mi></math> is the <em>minor</em> (minimum) moment of inertia about{" "}
              <math><msub><mi>X</mi><mi>b</mi></msub></math>, <math><mi>B</mi></math> is the <em>intermediate</em>{" "}
              moment of inertia about <math><msub><mi>Y</mi><mi>b</mi></msub></math>, and <math><mi>C</mi></math> is
              the <em>major</em> (maximum) moment of inertia about <math><msub><mi>Z</mi><mi>b</mi></msub></math>.
              Expressing the angular velocity vector as{" "}
              <math><mrow><mover><mi>ω</mi><mo>→</mo></mover><mo>=</mo><msup><mrow><mo>(</mo><mi>p</mi><mo>,</mo><mi>q</mi><mo>,</mo><mi>r</mi><mo>)</mo></mrow><mi>T</mi></msup></mrow></math>,
              the body-frame angular momentum vector is:
            </p>
            <div className="docs-eq">
              <math display="block">
                <mrow>
                  <mover><mi>H</mi><mo>→</mo></mover>
                  <mo>=</mo>
                  <mi mathvariant="bold">I</mi>
                  <mo>·</mo>
                  <mover><mi>ω</mi><mo>→</mo></mover>
                  <mo>=</mo>
                  <msub><mi>H</mi><mi>x</mi></msub><msub><mover><mi>u</mi><mo>^</mo></mover><mi>x</mi></msub>
                  <mo>+</mo>
                  <msub><mi>H</mi><mi>y</mi></msub><msub><mover><mi>u</mi><mo>^</mo></mover><mi>y</mi></msub>
                  <mo>+</mo>
                  <msub><mi>H</mi><mi>z</mi></msub><msub><mover><mi>u</mi><mo>^</mo></mover><mi>z</mi></msub>
                  <mo>=</mo>
                  <mi>A</mi><mi>p</mi><msub><mover><mi>u</mi><mo>^</mo></mover><mi>x</mi></msub>
                  <mo>+</mo>
                  <mi>B</mi><mi>q</mi><msub><mover><mi>u</mi><mo>^</mo></mover><mi>y</mi></msub>
                  <mo>+</mo>
                  <mi>C</mi><mi>r</mi><msub><mover><mi>u</mi><mo>^</mo></mover><mi>z</mi></msub>
                </mrow>
              </math>
            </div>
            <p>
              Applying the transport theorem to Newton–Euler&apos;s rotational law with zero external torque (
              <math><mrow><msub><mover><mi>M</mi><mo>→</mo></mover><mi>ext</mi></msub><mo>=</mo><mover><mn>0</mn><mo>→</mo></mover></mrow></math>
              ) yields Euler&apos;s rotational equations in vector and component form:
            </p>
            <div className="docs-eq">
              <math display="block">
                <mrow>
                  <mfrac><mrow><mi>d</mi><mover><mi>H</mi><mo>→</mo></mover></mrow><mrow><mi>d</mi><mi>t</mi></mrow></mfrac>
                  <mo>+</mo>
                  <mover><mi>ω</mi><mo>→</mo></mover><mo>×</mo><mover><mi>H</mi><mo>→</mo></mover>
                  <mo>=</mo>
                  <mover><mn>0</mn><mo>→</mo></mover>
                </mrow>
              </math>
              <math display="block" style={{ marginTop: 10 }}>
                <mrow>
                  <mi>A</mi><mover><mi>p</mi><mo>˙</mo></mover><mo>=</mo><mo>(</mo><mi>B</mi><mo>−</mo><mi>C</mi><mo>)</mo><mi>q</mi><mi>r</mi>
                  <mo>,</mo><mspace width="1.6em" />
                  <mi>B</mi><mover><mi>q</mi><mo>˙</mo></mover><mo>=</mo><mo>(</mo><mi>C</mi><mo>−</mo><mi>A</mi><mo>)</mo><mi>r</mi><mi>p</mi>
                  <mo>,</mo><mspace width="1.6em" />
                  <mi>C</mi><mover><mi>r</mi><mo>˙</mo></mover><mo>=</mo><mo>(</mo><mi>A</mi><mo>−</mo><mi>B</mi><mo>)</mo><mi>p</mi><mi>q</mi>
                </mrow>
              </math>
            </div>
          </section>

          {/* SECTION 2: First Integrals */}
          <section id="sec-integrals" className="docs-section">
            <h2>2. First Integrals of Motion: Kinetic Energy &amp; Angular Momentum</h2>
            <p>
              Two fundamental scalar quantities characterize the rotational state of the spacecraft: the rotational
              kinetic energy <math><mi>T</mi></math> and the magnitude of the angular momentum vector{" "}
              <math><mi>H</mi></math>:
            </p>
            <div className="docs-eq">
              <math display="block">
                <mrow>
                  <mi>T</mi>
                  <mo>≡</mo>
                  <mfrac><mn>1</mn><mn>2</mn></mfrac>
                  <mover><mi>ω</mi><mo>→</mo></mover>
                  <mo>·</mo>
                  <mover><mi>H</mi><mo>→</mo></mover>
                  <mo>=</mo>
                  <mfrac><mn>1</mn><mn>2</mn></mfrac>
                  <mover><mi>ω</mi><mo>→</mo></mover>
                  <mo>·</mo>
                  <mi mathvariant="bold">I</mi>
                  <mo>·</mo>
                  <mover><mi>ω</mi><mo>→</mo></mover>
                  <mo>=</mo>
                  <mfrac><mn>1</mn><mn>2</mn></mfrac>
                  <mo>(</mo>
                  <mi>A</mi><msup><mi>p</mi><mn>2</mn></msup><mo>+</mo>
                  <mi>B</mi><msup><mi>q</mi><mn>2</mn></msup><mo>+</mo>
                  <mi>C</mi><msup><mi>r</mi><mn>2</mn></msup>
                  <mo>)</mo>
                </mrow>
              </math>
              <math display="block" style={{ marginTop: 10 }}>
                <mrow>
                  <mi>H</mi>
                  <mo>≡</mo>
                  <mo>∥</mo><mover><mi>H</mi><mo>→</mo></mover><mo>∥</mo>
                  <mo>=</mo>
                  <msqrt>
                    <mrow>
                      <msubsup><mi>H</mi><mi>x</mi><mn>2</mn></msubsup><mo>+</mo>
                      <msubsup><mi>H</mi><mi>y</mi><mn>2</mn></msubsup><mo>+</mo>
                      <msubsup><mi>H</mi><mi>z</mi><mn>2</mn></msubsup>
                    </mrow>
                  </msqrt>
                  <mo>=</mo>
                  <msqrt>
                    <mrow>
                      <msup><mi>A</mi><mn>2</mn></msup><msup><mi>p</mi><mn>2</mn></msup><mo>+</mo>
                      <msup><mi>B</mi><mn>2</mn></msup><msup><mi>q</mi><mn>2</mn></msup><mo>+</mo>
                      <msup><mi>C</mi><mn>2</mn></msup><msup><mi>r</mi><mn>2</mn></msup>
                    </mrow>
                  </msqrt>
                </mrow>
              </math>
            </div>
            <p>
              Taking the dot product of Euler&apos;s equation{" "}
              <math><mrow><mover><mover><mi>H</mi><mo>→</mo></mover><mo>˙</mo></mover><mo>=</mo><mo>−</mo><mover><mi>ω</mi><mo>→</mo></mover><mo>×</mo><mover><mi>H</mi><mo>→</mo></mover></mrow></math>{" "}
              with <math><mover><mi>ω</mi><mo>→</mo></mover></math> and with <math><mover><mi>H</mi><mo>→</mo></mover></math>{" "}
              immediately shows that both quantities are exact first integrals (strictly conserved):
            </p>
            <div className="docs-eq">
              <math display="block">
                <mrow>
                  <mover><mi>T</mi><mo>˙</mo></mover>
                  <mo>=</mo>
                  <mover><mi>ω</mi><mo>→</mo></mover><mo>·</mo><mover><mover><mi>H</mi><mo>→</mo></mover><mo>˙</mo></mover>
                  <mo>=</mo>
                  <mo>−</mo><mover><mi>ω</mi><mo>→</mo></mover><mo>·</mo>
                  <mo>(</mo><mover><mi>ω</mi><mo>→</mo></mover><mo>×</mo><mover><mi>H</mi><mo>→</mo></mover><mo>)</mo>
                  <mo>=</mo><mn>0</mn>
                  <mspace width="1.2em" /><mo>⇒</mo><mspace width="1.2em" />
                  <mi>A</mi><msup><mi>p</mi><mn>2</mn></msup><mo>+</mo><mi>B</mi><msup><mi>q</mi><mn>2</mn></msup><mo>+</mo><mi>C</mi><msup><mi>r</mi><mn>2</mn></msup>
                  <mo>=</mo><mn>2</mn><mi>T</mi><mo>=</mo><mi>const</mi>
                </mrow>
              </math>
              <math display="block" style={{ marginTop: 10 }}>
                <mrow>
                  <mfrac><mi>d</mi><mrow><mi>d</mi><mi>t</mi></mrow></mfrac>
                  <mo>(</mo><mfrac><mn>1</mn><mn>2</mn></mfrac><msup><mi>H</mi><mn>2</mn></msup><mo>)</mo>
                  <mo>=</mo>
                  <mover><mi>H</mi><mo>→</mo></mover><mo>·</mo><mover><mover><mi>H</mi><mo>→</mo></mover><mo>˙</mo></mover>
                  <mo>=</mo>
                  <mo>−</mo><mover><mi>H</mi><mo>→</mo></mover><mo>·</mo>
                  <mo>(</mo><mover><mi>ω</mi><mo>→</mo></mover><mo>×</mo><mover><mi>H</mi><mo>→</mo></mover><mo>)</mo>
                  <mo>=</mo><mn>0</mn>
                  <mspace width="1.2em" /><mo>⇒</mo><mspace width="1.2em" />
                  <msup><mi>A</mi><mn>2</mn></msup><msup><mi>p</mi><mn>2</mn></msup><mo>+</mo><msup><mi>B</mi><mn>2</mn></msup><msup><mi>q</mi><mn>2</mn></msup><mo>+</mo><msup><mi>C</mi><mn>2</mn></msup><msup><mi>r</mi><mn>2</mn></msup>
                  <mo>=</mo><msup><mi>H</mi><mn>2</mn></msup><mo>=</mo><mi>const</mi>
                </mrow>
              </math>
            </div>

            <figure className="docs-figure">
              <div className="docs-figure-grid">
                <div>
                  <img src={figs.ellipsoidW} alt="Energy and Momentum Ellipsoids intersecting in (p, q, r)-space" />
                  <div className="docs-subcap">(a) Angular Velocity Space <math><mrow><mo>(</mo><mi>p</mi><mo>,</mo><mi>q</mi><mo>,</mo><mi>r</mi><mo>)</mo></mrow></math></div>
                </div>
                <div>
                  <img src={figs.ellipsoidH} alt="Momentum Sphere and Energy Ellipsoid intersecting in (Hx, Hy, Hz)-space" />
                  <div className="docs-subcap">(b) Angular Momentum Space <math><mrow><mo>(</mo><msub><mi>H</mi><mi>x</mi></msub><mo>,</mo><msub><mi>H</mi><mi>y</mi></msub><mo>,</mo><msub><mi>H</mi><mi>z</mi></msub><mo>)</mo></mrow></math></div>
                </div>
              </div>
              <figcaption>
                <strong>Figure 1 (Rendered by Polhode Studio).</strong> Exact intersection (magenta/gold curves) of the
                conserved Energy Ellipsoid (blue) and Momentum surface (orange ellipsoid in{" "}
                <math><mover><mi>ω</mi><mo>→</mo></mover></math>-space; white sphere in{" "}
                <math><mover><mi>H</mi><mo>→</mo></mover></math>-space) for{" "}
                <math><mrow><mi>A</mi><mo>=</mo><mn>1.0</mn><mo>,</mo><mspace width="0.3em" /><mi>B</mi><mo>=</mo><mn>2.0</mn><mo>,</mo><mspace width="0.3em" /><mi>C</mi><mo>=</mo><mn>2.6</mn></mrow></math>.
              </figcaption>
            </figure>
          </section>

          {/* SECTION 3: Polhodes, Herpolhodes & Poinsot's Construction */}
          <section id="sec-poinsot" className="docs-section">
            <h2>3. Polhodes, Herpolhodes &amp; Poinsot&apos;s Construction</h2>

            <div className="docs-callout docs-callout-blue">
              <div className="docs-callout-title">Definitions: Polhode &amp; Herpolhode</div>
              <ul>
                <li>
                  <strong>Polhode</strong> (Greek <em>pólos</em> &ldquo;axis&rdquo; + <em>hodós</em> &ldquo;path&rdquo;):
                  The 3D curve traced by the tip of <math><mover><mi>ω</mi><mo>→</mo></mover></math> (or equivalently{" "}
                  <math><mover><mi>H</mi><mo>→</mo></mover></math>) in the body-fixed principal frame{" "}
                  <math><mrow><mo>(</mo><msub><mi>X</mi><mi>b</mi></msub><mo>,</mo><msub><mi>Y</mi><mi>b</mi></msub><mo>,</mo><msub><mi>Z</mi><mi>b</mi></msub><mo>)</mo></mrow></math>.
                  Geometrically, it is the exact curve of intersection of the conserved energy and momentum surfaces.
                </li>
                <li>
                  <strong>Herpolhode</strong> (&ldquo;serpentine pole-path&rdquo;): The curve traced by the tip of{" "}
                  <math><mover><mi>ω</mi><mo>→</mo></mover></math> in the inertial frame{" "}
                  <math><mrow><mo>(</mo><msub><mi>X</mi><mi>i</mi></msub><mo>,</mo><msub><mi>Y</mi><mi>i</mi></msub><mo>,</mo><msub><mi>Z</mi><mi>i</mi></msub><mo>)</mo></mrow></math>{" "}
                  on the fixed <em>invariable plane</em>. Unlike the polhode, the herpolhode is generally open
                  (quasi-periodic) and lies within an annular ring.
                </li>
              </ul>
            </div>

            <h3>Poinsot&apos;s Rolling-Ellipsoid Construction (1834)</h3>
            <p>
              In the inertial frame, the angular momentum vector <math><mover><mi>H</mi><mo>→</mo></mover></math> is
              strictly constant in both magnitude and direction (aligned with{" "}
              <math><mrow><mo>+</mo><msub><mi>Z</mi><mi>i</mi></msub></mrow></math> in Polhode Studio). Because{" "}
              <math><mrow><mover><mi>ω</mi><mo>→</mo></mover><mo>·</mo><mover><mi>H</mi><mo>→</mo></mover><mo>=</mo><mn>2</mn><mi>T</mi><mo>=</mo><mi>const</mi></mrow></math>,
              the projection of <math><mover><mi>ω</mi><mo>→</mo></mover></math> onto{" "}
              <math><mover><mi>H</mi><mo>→</mo></mover></math> is constant:
            </p>
            <div className="docs-eq">
              <math display="block">
                <mrow>
                  <msub><mi>ω</mi><mo>∥</mo></msub>
                  <mo>=</mo>
                  <mfrac>
                    <mrow><mover><mi>ω</mi><mo>→</mo></mover><mo>·</mo><mover><mi>H</mi><mo>→</mo></mover></mrow>
                    <mi>H</mi>
                  </mfrac>
                  <mo>=</mo>
                  <mfrac><mrow><mn>2</mn><mi>T</mi></mrow><mi>H</mi></mfrac>
                  <mo>=</mo><mi>const</mi>
                </mrow>
              </math>
            </div>
            <p>
              Thus the tip of <math><mover><mi>ω</mi><mo>→</mo></mover></math> always lies in a fixed plane
              perpendicular to <math><mover><mi>H</mi><mo>→</mo></mover></math>—the <strong>Invariable Plane</strong>.
              Moreover, the outward normal to the body-fixed Inertia Ellipsoid{" "}
              <math><mrow><mover><mi>ω</mi><mo>→</mo></mover><mo>·</mo><mi mathvariant="bold">I</mi><mo>·</mo><mover><mi>ω</mi><mo>→</mo></mover><mo>=</mo><mn>2</mn><mi>T</mi></mrow></math>{" "}
              at <math><mover><mi>ω</mi><mo>→</mo></mover></math> is parallel to{" "}
              <math><mrow><mi mathvariant="bold">I</mi><mo>·</mo><mover><mi>ω</mi><mo>→</mo></mover><mo>=</mo><mover><mi>H</mi><mo>→</mo></mover></mrow></math>,
              meaning the inertia ellipsoid is always tangent to the Invariable Plane at{" "}
              <math><mover><mi>ω</mi><mo>→</mo></mover></math> and rolls without slipping—tracing the{" "}
              <em>polhode</em> on itself and the <em>herpolhode</em> on the plane.
            </p>

            <figure className="docs-figure">
              <img src={figs.poinsotInertial} alt="Poinsot's rolling inertia ellipsoid and herpolhode in the inertial frame" />
              <figcaption>
                <strong>Figure 2 (Rendered by Polhode Studio).</strong> Inertial-frame Poinsot construction: the
                translucent Inertia Ellipsoid rotates with the spacecraft and rolls strictly tangent to the horizontal
                Invariable Plane at the tip of <math><mover><mi>ω</mi><mo>→</mo></mover></math>, tracing the orange{" "}
                <em>herpolhode</em> while <math><mover><mi>H</mi><mo>→</mo></mover></math> remains fixed along{" "}
                <math><mrow><mo>+</mo><msub><mi>Z</mi><mi>i</mi></msub></mrow></math>.
              </figcaption>
            </figure>

            <h3>Dual Momentum-Sphere Representation</h3>
            <p>
              Rewriting the two first integrals in terms of body angular momentum{" "}
              <math><mrow><mo>(</mo><msub><mi>H</mi><mi>x</mi></msub><mo>,</mo><msub><mi>H</mi><mi>y</mi></msub><mo>,</mo><msub><mi>H</mi><mi>z</mi></msub><mo>)</mo></mrow></math>{" "}
              gives a fixed-radius <strong>Momentum Sphere</strong> intersected by an <strong>Energy Ellipsoid</strong>:
            </p>
            <div className="docs-eq">
              <math display="block">
                <mrow>
                  <msubsup><mi>H</mi><mi>x</mi><mn>2</mn></msubsup><mo>+</mo>
                  <msubsup><mi>H</mi><mi>y</mi><mn>2</mn></msubsup><mo>+</mo>
                  <msubsup><mi>H</mi><mi>z</mi><mn>2</mn></msubsup><mo>=</mo><msup><mi>H</mi><mn>2</mn></msup>
                  <mspace width="1.6em" /><mo>∩</mo><mspace width="1.6em" />
                  <mfrac><msubsup><mi>H</mi><mi>x</mi><mn>2</mn></msubsup><mi>A</mi></mfrac><mo>+</mo>
                  <mfrac><msubsup><mi>H</mi><mi>y</mi><mn>2</mn></msubsup><mi>B</mi></mfrac><mo>+</mo>
                  <mfrac><msubsup><mi>H</mi><mi>z</mi><mn>2</mn></msubsup><mi>C</mi></mfrac><mo>=</mo><mn>2</mn><mi>T</mi>
                </mrow>
              </math>
            </div>
            <p>
              Defining the effective moment of inertia{" "}
              <math><mrow><msub><mi>I</mi><mi>eff</mi></msub><mo>≡</mo><mfrac><msup><mi>H</mi><mn>2</mn></msup><mrow><mn>2</mn><mi>T</mi></mrow></mfrac><mo>∈</mo><mo>[</mo><mi>A</mi><mo>,</mo><mi>C</mi><mo>]</mo></mrow></math>{" "}
              parameterizes the entire family of polhodes on a single sphere of radius <math><mi>H</mi></math>.
            </p>
          </section>

          {/* SECTION 4: Computation */}
          <section id="sec-compute" className="docs-section">
            <h2>4. How to Compute Polhodes</h2>

            <h3>Method A: Analytical Projections &amp; Exact Parameterization</h3>
            <p>
              Eliminating one component (<math><mi>p</mi></math>, <math><mi>q</mi></math>, or <math><mi>r</mi></math>)
              at a time between the two conservation equations yields explicit conic-section projections onto the three
              principal planes:
            </p>
            <div className="docs-eq">
              <math display="block">
                <mrow>
                  <msup><mi>H</mi><mn>2</mn></msup><mo>−</mo><mn>2</mn><mi>T</mi><mi>A</mi><mo>:</mo><mspace width="1em" />
                  <mi>B</mi><mo>(</mo><mi>B</mi><mo>−</mo><mi>A</mi><mo>)</mo><msup><mi>q</mi><mn>2</mn></msup><mo>+</mo>
                  <mi>C</mi><mo>(</mo><mi>C</mi><mo>−</mo><mi>A</mi><mo>)</mo><msup><mi>r</mi><mn>2</mn></msup>
                  <mo>=</mo><msup><mi>H</mi><mn>2</mn></msup><mo>−</mo><mn>2</mn><mi>T</mi><mi>A</mi><mo>≥</mo><mn>0</mn>
                  <mspace width="1em" /><mtext>(Ellipses in </mtext><mi>q</mi><mtext>–</mtext><mi>r</mi><mtext>)</mtext>
                </mrow>
              </math>
              <math display="block" style={{ marginTop: 8 }}>
                <mrow>
                  <mn>2</mn><mi>T</mi><mi>C</mi><mo>−</mo><msup><mi>H</mi><mn>2</mn></msup><mo>:</mo><mspace width="1em" />
                  <mi>A</mi><mo>(</mo><mi>C</mi><mo>−</mo><mi>A</mi><mo>)</mo><msup><mi>p</mi><mn>2</mn></msup><mo>+</mo>
                  <mi>B</mi><mo>(</mo><mi>C</mi><mo>−</mo><mi>B</mi><mo>)</mo><msup><mi>q</mi><mn>2</mn></msup>
                  <mo>=</mo><mn>2</mn><mi>T</mi><mi>C</mi><mo>−</mo><msup><mi>H</mi><mn>2</mn></msup><mo>≥</mo><mn>0</mn>
                  <mspace width="1em" /><mtext>(Ellipses in </mtext><mi>p</mi><mtext>–</mtext><mi>q</mi><mtext>)</mtext>
                </mrow>
              </math>
              <math display="block" style={{ marginTop: 8 }}>
                <mrow>
                  <msup><mi>H</mi><mn>2</mn></msup><mo>−</mo><mn>2</mn><mi>T</mi><mi>B</mi><mo>:</mo><mspace width="1em" />
                  <mi>C</mi><mo>(</mo><mi>C</mi><mo>−</mo><mi>B</mi><mo>)</mo><msup><mi>r</mi><mn>2</mn></msup><mo>−</mo>
                  <mi>A</mi><mo>(</mo><mi>B</mi><mo>−</mo><mi>A</mi><mo>)</mo><msup><mi>p</mi><mn>2</mn></msup>
                  <mo>=</mo><msup><mi>H</mi><mn>2</mn></msup><mo>−</mo><mn>2</mn><mi>T</mi><mi>B</mi>
                  <mspace width="1em" /><mtext>(Hyperbolas in </mtext><mi>p</mi><mtext>–</mtext><mi>r</mi><mtext>)</mtext>
                </mrow>
              </math>
            </div>
            <p>
              In Polhode Studio, every conservative polhode is computed via this exact closed-form elliptical
              parameterization—so loops are always 100% closed even for nearly spherical bodies or curves arbitrarily
              close to the separatrix.
            </p>

            <div className="docs-callout docs-callout-red">
              <div className="docs-callout-title">
                Separatrices (Critical Case:{" "}
                <math><mrow><msub><mi>I</mi><mi>eff</mi></msub><mo>=</mo><mi>B</mi></mrow></math>, or{" "}
                <math><mrow><msup><mi>H</mi><mn>2</mn></msup><mo>=</mo><mn>2</mn><mi>T</mi><mi>B</mi></mrow></math>)
              </div>
              <p style={{ margin: "4px 0 8px" }}>
                When <math><mrow><msup><mi>H</mi><mn>2</mn></msup><mo>=</mo><mn>2</mn><mi>T</mi><mi>B</mi></mrow></math>,
                the hyperbola in the <math><mrow><mi>p</mi><mtext>–</mtext><mi>r</mi></mrow></math> plane degenerates
                into two intersecting straight lines—lifting to two great-circle planes on the Momentum Sphere
                intersecting at the unstable intermediate poles{" "}
                <math><mrow><mo>±</mo><msub><mi>Y</mi><mi>b</mi></msub></mrow></math>:
              </p>
              <div className="docs-eq" style={{ margin: 0 }}>
                <math display="block">
                  <mrow>
                    <mi>p</mi><mo>=</mo><mo>±</mo>
                    <msqrt>
                      <mfrac>
                        <mrow><mi>C</mi><mo>(</mo><mi>C</mi><mo>−</mo><mi>B</mi><mo>)</mo></mrow>
                        <mrow><mi>A</mi><mo>(</mo><mi>B</mi><mo>−</mo><mi>A</mi><mo>)</mo></mrow>
                      </mfrac>
                    </msqrt>
                    <mspace width="0.25em" /><mi>r</mi>
                    <mspace width="1.8em" /><mo>⟺</mo><mspace width="1.8em" />
                    <msub><mi>H</mi><mi>x</mi></msub><mo>=</mo><mo>±</mo>
                    <msqrt>
                      <mfrac>
                        <mrow><mi>A</mi><mo>(</mo><mi>C</mi><mo>−</mo><mi>B</mi><mo>)</mo></mrow>
                        <mrow><mi>C</mi><mo>(</mo><mi>B</mi><mo>−</mo><mi>A</mi><mo>)</mo></mrow>
                      </mfrac>
                    </msqrt>
                    <mspace width="0.25em" /><msub><mi>H</mi><mi>z</mi></msub>
                  </mrow>
                </math>
              </div>
            </div>

            <h3>Method B: Numerical Integration &amp; Attitude Kinematics</h3>
            <p>
              To animate the time history of the spacecraft in both body and inertial frames, Polhode Studio integrates
              Euler&apos;s equations coupled with unit quaternion kinematics{" "}
              <math><mrow><mover><mi mathvariant="bold">q</mi><mo>˙</mo></mover><mo>=</mo><mfrac><mn>1</mn><mn>2</mn></mfrac><mi mathvariant="bold">q</mi><mo>⊗</mo><msup><mrow><mo>[</mo><mn>0</mn><mo>,</mo><mi>p</mi><mo>,</mo><mi>q</mi><mo>,</mo><mi>r</mi><mo>]</mo></mrow><mi>T</mi></msup></mrow></math>{" "}
              using a sub-stepped 4th-order Runge–Kutta (RK4) solver (16 substeps per frame), conserving{" "}
              <math><mi>T</mi></math>, <math><mi>H</mi></math>, and the inertial vector{" "}
              <math><mover><mi>H</mi><mo>→</mo></mover></math> to near machine precision.
            </p>
          </section>

          {/* SECTION 5: Stability & Dissipation */}
          <section id="sec-stability" className="docs-section">
            <h2>5. Stability of Principal Inertia Axes &amp; Energy Dissipation</h2>
            <p>
              The global topology of the polhodes on the Momentum Sphere directly reveals the stability of pure spin
              about each principal inertia axis:
            </p>

            <figure className="docs-figure">
              <img src={figs.topologySphere} alt="Polhode family and separatrices on the Momentum Sphere rendered by Polhode Studio" />
              <figcaption>
                <strong>Figure 3 (Rendered by Polhode Studio).</strong> Complete polhode topology on the Momentum
                Sphere (<math><mrow><mi>A</mi><mo>=</mo><mn>1.0</mn><mo>,</mo><mspace width="0.3em" /><mi>B</mi><mo>=</mo><mn>2.0</mn><mo>,</mo><mspace width="0.3em" /><mi>C</mi><mo>=</mo><mn>2.6</mn></mrow></math>).
                Blue minor-axis loops surround <math><mrow><mo>±</mo><msub><mi>X</mi><mi>b</mi></msub></mrow></math>{" "}
                and green major-axis loops surround <math><mrow><mo>±</mo><msub><mi>Z</mi><mi>b</mi></msub></mrow></math>{" "}
                (Lyapunov stable centers), while red dashed separatrices intersect at the unstable saddle{" "}
                <math><mrow><mo>±</mo><msub><mi>Y</mi><mi>b</mi></msub></mrow></math>. Surface flow arrows indicate
                the exact circulation direction of <math><mover><mi>ω</mi><mo>→</mo></mover></math> and{" "}
                <math><mover><mi>H</mi><mo>→</mo></mover></math> along each polhode and separatrix branch.
              </figcaption>
            </figure>

            <div className="docs-table-wrap">
              <table className="docs-table">
                <thead>
                  <tr>
                    <th>Principal Axis</th>
                    <th>Inertia</th>
                    <th>Polhode Topology</th>
                    <th>Rigid Body</th>
                    <th>Real Spacecraft (<math><mrow><mi>γ</mi><mo>&gt;</mo><mn>0</mn></mrow></math>)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td style={{ color: "var(--minor)" }}>Minor (<math><mrow><mo>±</mo><msub><mi>X</mi><mi>b</mi></msub></mrow></math>)</td>
                    <td><math><mi>A</mi></math> (min)</td>
                    <td>Small closed ellipses</td>
                    <td style={{ color: "var(--major)" }}>Lyapunov Stable</td>
                    <td style={{ color: "var(--inter)" }}>Unstable (drifts to <math><mrow><mo>±</mo><msub><mi>Z</mi><mi>b</mi></msub></mrow></math>)</td>
                  </tr>
                  <tr>
                    <td style={{ color: "var(--inter)" }}>Intermediate (<math><mrow><mo>±</mo><msub><mi>Y</mi><mi>b</mi></msub></mrow></math>)</td>
                    <td><math><mi>B</mi></math> (mid)</td>
                    <td>Hyperbolic saddle &amp; separatrices</td>
                    <td style={{ color: "var(--inter)" }}>Unstable</td>
                    <td style={{ color: "var(--inter)" }}>Unstable</td>
                  </tr>
                  <tr>
                    <td style={{ color: "var(--major)" }}>Major (<math><mrow><mo>±</mo><msub><mi>Z</mi><mi>b</mi></msub></mrow></math>)</td>
                    <td><math><mi>C</mi></math> (max)</td>
                    <td>Small closed ellipses</td>
                    <td style={{ color: "var(--major)" }}>Lyapunov Stable</td>
                    <td style={{ color: "var(--major)" }}>Asymptotically Stable (<math><msub><mi>T</mi><mi>min</mi></msub></math>)</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="docs-callout docs-callout-amber">
              <div className="docs-callout-title">Intermediate Axis Theorem (Dzhanibekov / Tennis Racket Effect)</div>
              <p style={{ margin: 0 }}>
                Because <math><mrow><mo>±</mo><msub><mi>Y</mi><mi>b</mi></msub></mrow></math> is a hyperbolic
                saddle, any infinitesimal perturbation pushes <math><mover><mi>H</mi><mo>→</mo></mover></math> onto a
                polhode hugging the separatrix all the way to the opposite pole{" "}
                <math><mrow><mo>−</mo><msub><mi>Y</mi><mi>b</mi></msub></mrow></math> and back. In inertial space,
                the spacecraft executes dramatic periodic 180° flips—try the{" "}
                <em>Intermediate Axis Flip (Dzhanibekov)</em> preset with the <em>T-Handle</em> model!
              </p>
            </div>

            <div className="docs-callout docs-callout-purple">
              <div className="docs-callout-title">The Major-Axis Rule (Explorer 1, 1958)</div>
              <p style={{ margin: "4px 0 8px" }}>
                Real spacecraft lose rotational energy via fuel slosh, structural flexing, and whip-antenna damping.
                Internal forces cannot change external angular momentum (<math><mrow><mover><mi>H</mi><mo>˙</mo></mover><mo>=</mo><mn>0</mn></mrow></math>),
                so <math><mover><mi>H</mi><mo>→</mo></mover></math> must stay on the Momentum Sphere while{" "}
                <math><mrow><mover><mi>T</mi><mo>˙</mo></mover><mo>≤</mo><mn>0</mn></mrow></math> drives{" "}
                <math><mrow><msub><mi>I</mi><mi>eff</mi></msub><mo>=</mo><msup><mi>H</mi><mn>2</mn></msup><mo>/</mo><mo>(</mo><mn>2</mn><mi>T</mi><mo>)</mo></mrow></math>{" "}
                monotonically from <math><mi>A</mi></math> to <math><mi>C</mi></math>. Polhode Studio models this with
                an exact <math><mrow><mo>∥</mo><mover><mi>H</mi><mo>→</mo></mover><mo>∥</mo></mrow></math>-conserving
                gradient-flow damping term:
              </p>
              <div className="docs-eq" style={{ margin: 0 }}>
                <math display="block">
                  <mrow>
                    <mover><mover><mi>H</mi><mo>→</mo></mover><mo>˙</mo></mover>
                    <mo>=</mo>
                    <mo>−</mo><mover><mi>ω</mi><mo>→</mo></mover><mo>×</mo><mover><mi>H</mi><mo>→</mo></mover>
                    <mo>−</mo><mi>γ</mi>
                    <mo>(</mo>
                    <mover><mi>ω</mi><mo>→</mo></mover>
                    <mo>−</mo>
                    <mfrac>
                      <mrow><mover><mi>ω</mi><mo>→</mo></mover><mo>·</mo><mover><mi>H</mi><mo>→</mo></mover></mrow>
                      <msup><mi>H</mi><mn>2</mn></msup>
                    </mfrac>
                    <mover><mi>H</mi><mo>→</mo></mover>
                    <mo>)</mo>
                  </mrow>
                </math>
              </div>
              <p style={{ margin: "8px 0 0" }}>
                Consequently, a minor-axis spinner (like the pencil-shaped <em>Explorer 1</em>) spirals outward from{" "}
                <math><mrow><mo>±</mo><msub><mi>X</mi><mi>b</mi></msub></mrow></math>, crosses the conservative
                separatrix, and settles into a flat spin about its major axis{" "}
                <math><mrow><mo>±</mo><msub><mi>Z</mi><mi>b</mi></msub></mrow></math> (minimum energy state{" "}
                <math><mrow><msub><mi>T</mi><mi>min</mi></msub><mo>=</mo><msup><mi>H</mi><mn>2</mn></msup><mo>/</mo><mo>(</mo><mn>2</mn><mi>C</mi><mo>)</mo></mrow></math>).
              </p>
            </div>

            <figure className="docs-figure">
              <img src={figs.dissipationSpirals} alt="Dissipative spiraling trajectories from minor axis to major axis rendered by Polhode Studio" />
              <figcaption>
                <strong>Figure 4 (Rendered by Polhode Studio).</strong> Dissipative phase portrait (
                <math><mrow><mi>γ</mi><mo>=</mo><mn>0.07</mn></mrow></math>) on the Momentum Sphere: violet trajectories
                and surface flow arrows spiral outward from the unstable minor-axis source{" "}
                <math><mrow><mo>±</mo><msub><mi>X</mi><mi>b</mi></msub></mrow></math>, cross the dashed conservative
                separatrix, and converge onto the asymptotically stable major-axis sink{" "}
                <math><mrow><mo>±</mo><msub><mi>Z</mi><mi>b</mi></msub></mrow></math>.
              </figcaption>
            </figure>
          </section>

          <footer className="docs-footer">
            <span>Polhode Studio — Developed by Hodei Urrutxua (2026)</span>
            <button type="button" className="btn btn-primary" onClick={onClose}>
              <ArrowLeft size={14} />
              Return to 3D Simulator
            </button>
          </footer>
        </article>
      </div>
    </div>
  );
};
