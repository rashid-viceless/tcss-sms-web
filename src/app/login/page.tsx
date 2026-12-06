
"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
  Eye,
  EyeOff,
  Globe2,
  GraduationCap,
  LockKeyhole,
  Mail,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
} from "lucide-react";
import { supabase } from "@/lib/supabase";

const stories = [
  {
    eyebrow: "Learning without limits",
    title: "Where bright minds build bold futures.",
    description:
      "A thoughtful school experience, bringing every part of your community closer together.",
    highlight: "Curiosity",
  },
  {
    eyebrow: "A community that thrives",
    title: "Every learner deserves to shine.",
    description:
      "Give students, educators, and families the space to grow — together.",
    highlight: "Connection",
  },
  {
    eyebrow: "Made for what comes next",
    title: "Inspiring more than the classroom.",
    description:
      "The people and possibilities behind a brighter, more creative tomorrow.",
    highlight: "Possibility",
  },
];

export default function LoginPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [activeStory, setActiveStory] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setActiveStory((current) => (current + 1) % stories.length);
    }, 6500);

    return () => window.clearInterval(timer);
  }, []);

  async function handleLogin(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (loading) return;

    setLoading(true);
    setErrorMessage("");

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (error) {
        setErrorMessage(error.message);
        return;
      }

      if (!data.session || !data.user) {
        setErrorMessage(
          "Login succeeded, but no valid session was created."
        );
        return;
      }

      const {
        data: { user },
        error: verificationError,
      } = await supabase.auth.getUser();

      if (verificationError || !user) {
        setErrorMessage(
          verificationError?.message ||
            "Unable to verify your login session."
        );
        return;
      }

      router.replace("/");
      router.refresh();
    } catch (error) {
      console.error("Login error:", error);

      setErrorMessage(
        "Unable to sign in. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  const story = stories[activeStory];

  return (
    <main className="login-shell">
      <section
        className="login-story-panel"
        aria-label="About TCSS"
      >
        <div
          className="story-glow story-glow-one"
          aria-hidden="true"
        />
        <div
          className="story-glow story-glow-two"
          aria-hidden="true"
        />

        <header className="login-brand">
          <div className="login-brand-crest">
            <Image
              src="/logo.png"
              alt=""
              width={56}
              height={40}
              priority
            />
          </div>

          <div className="login-brand-copy">
            <span className="login-brand-name">
              The Creative Schooling System
              <span className="brand-trademark">™</span>
            </span>

            <span className="login-brand-tagline">
              A Project of RHB Group
            </span>
          </div>
        </header>

        <div className="story-copy" aria-live="polite">
          <div
            className="story-eyebrow"
            key={`eyebrow-${activeStory}`}
          >
            <span className="eyebrow-line" />
            {story.eyebrow}
          </div>

          <h1
            className="story-title"
            key={`title-${activeStory}`}
          >
            {story.title}
          </h1>

          <p
            className="story-description"
            key={`description-${activeStory}`}
          >
            {story.description}
          </p>
        </div>

        <div className="campus-scene" aria-hidden="true">
          <div className="scene-horizon" />

          <div className="floating-object floating-cap">
            <GraduationCap strokeWidth={1.35} />
          </div>

          <div className="floating-object floating-book">
            <BookOpen strokeWidth={1.35} />
          </div>

          <div className="floating-object floating-globe">
            <Globe2 strokeWidth={1.35} />
          </div>

          <div className="floating-object floating-sparkle">
            <Sparkles strokeWidth={1.4} />
          </div>

          <div className="scene-orbit orbit-one" />
          <div className="scene-orbit orbit-two" />

          <svg
            className="campus-illustration"
            viewBox="0 0 960 470"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              <linearGradient
                id="campusFront"
                x1="466"
                y1="126"
                x2="466"
                y2="393"
                gradientUnits="userSpaceOnUse"
              >
                <stop stopColor="#173B70" />
                <stop offset="1" stopColor="#0A2147" />
              </linearGradient>

              <linearGradient
                id="campusSide"
                x1="661"
                y1="165"
                x2="761"
                y2="364"
                gradientUnits="userSpaceOnUse"
              >
                <stop stopColor="#102D5B" />
                <stop offset="1" stopColor="#071A39" />
              </linearGradient>

              <linearGradient
                id="campusRoof"
                x1="320"
                y1="97"
                x2="669"
                y2="173"
                gradientUnits="userSpaceOnUse"
              >
                <stop stopColor="#FFC76A" />
                <stop offset="0.55" stopColor="#FFA928" />
                <stop offset="1" stopColor="#C97522" />
              </linearGradient>

              <linearGradient
                id="windowGlow"
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop
                  stopColor="#FFE1A8"
                  stopOpacity=".92"
                />
                <stop
                  offset="1"
                  stopColor="#FFA928"
                  stopOpacity=".28"
                />
              </linearGradient>

              <radialGradient
                id="groundGlow"
                cx="0"
                cy="0"
                r="1"
                gradientTransform="matrix(0 170 -430 0 489 360)"
                gradientUnits="userSpaceOnUse"
              >
                <stop
                  stopColor="#D38A35"
                  stopOpacity=".31"
                />
                <stop
                  offset="1"
                  stopColor="#D38A35"
                  stopOpacity="0"
                />
              </radialGradient>

              <filter
                id="buildingShadow"
                x="226"
                y="76"
                width="574"
                height="376"
                filterUnits="userSpaceOnUse"
              >
                <feGaussianBlur stdDeviation="17" />
              </filter>
            </defs>

            <ellipse
              cx="489"
              cy="367"
              rx="430"
              ry="101"
              fill="url(#groundGlow)"
            />

            <ellipse
              cx="497"
              cy="393"
              rx="347"
              ry="25"
              fill="#020C20"
              fillOpacity=".42"
              filter="url(#buildingShadow)"
            />

            <path
              d="M75 378 228 325v85L75 447v-69Z"
              fill="#0B2146"
            />
            <path
              d="m75 378 153-53 34 21-151 55-36-23Z"
              fill="#24466F"
            />
            <path
              d="m763 343 132 45v56l-132-42v-59Z"
              fill="#091B3A"
            />
            <path
              d="m763 343 34-19 98 37-32 26-100-44Z"
              fill="#1B3B68"
            />

            <path
              d="M310 151h343l105 38v168l-105-34V151H310Z"
              fill="url(#campusSide)"
            />
            <path
              d="m653 151 105 38v168l-105-34V151Z"
              fill="#0A1D40"
            />
            <path
              d="M284 162h369v183H284V162Z"
              fill="url(#campusFront)"
            />
            <path
              d="M266 162h405l-55-39H320l-54 39Z"
              fill="url(#campusRoof)"
            />
            <path
              d="m671 162 87 27-48-40-39 13Z"
              fill="#C77B2D"
            />

            <path
              d="M414 109h109V55l-16-16-77 12-16 58Z"
              fill="#143361"
            />
            <path
              d="m414 55 54-41 55 41-54 23-55-23Z"
              fill="#F2A638"
            />
            <path
              d="M438 58h61v51h-61V58Z"
              fill="#193D72"
            />
            <path
              d="M453 58v51m31-51v51"
              stroke="#FFA928"
              strokeOpacity=".38"
              strokeWidth="2"
            />
            <path
              d="M464 40h8v29h-8z"
              fill="#FFE2A9"
            />
            <path
              d="M467 35v-8"
              stroke="#FFE2A9"
              strokeWidth="2"
              strokeLinecap="round"
            />

            <path
              d="M305 174h327v155H305V174Z"
              fill="url(#campusFront)"
            />
            <path
              d="M319 188h299v141H319V188Z"
              stroke="#5B79A3"
              strokeOpacity=".4"
              strokeWidth="2"
            />
            <path
              d="M444 188h67v141h-67V188Z"
              fill="#0B2044"
            />
            <path
              d="M452 195h51v59h-51v-59Z"
              fill="url(#windowGlow)"
              fillOpacity=".86"
            />
            <path
              d="M452 266h51v63h-51v-63Z"
              fill="#091B3B"
            />
            <path
              d="M477.5 195v59m-25.5-29.5h51m-25.5 42v62m-25.5-31h51"
              stroke="#18345D"
              strokeWidth="3"
            />

            <path
              d="M337 200h76v48h-76v-48Zm-1 67h77v47h-77v-47Zm187-67h77v48h-77v-48Zm0 67h77v47h-77v-47Z"
              fill="url(#windowGlow)"
              fillOpacity=".86"
            />
            <path
              d="M375 200v48m-38-24h76m-38 43v47m-38-23h77m186-91v48m-39-24h77m-38 43v47m-39-23h77"
              stroke="#1D3C68"
              strokeWidth="3"
            />
            <path
              d="M302 173h337"
              stroke="#FFE0A0"
              strokeOpacity=".54"
              strokeWidth="3"
            />
            <path
              d="M284 343h369"
              stroke="#F0B45A"
              strokeOpacity=".65"
              strokeWidth="3"
            />

            <path
              d="m392 343 29-20h108l32 20v16H392v-16Z"
              fill="#091B3A"
            />
            <path
              d="M421 323h108l19 20H401l20-20Z"
              fill="#24436D"
            />
            <path
              d="M450 343h50v55h-50v-55Z"
              fill="#071831"
            />
            <path
              d="M445 398h60v8h-60v-8Zm-15 9h91v8h-91v-8Zm-18 9h126v8H412v-8Z"
              fill="#D59343"
              fillOpacity=".75"
            />

            <path
              d="M117 375c23-23 45-23 68 0m-78 7c26-30 52-30 78 0m648-35c20-22 41-22 61 0m-72 9c24-29 48-29 72 0"
              stroke="#D4A45C"
              strokeOpacity=".28"
              strokeWidth="2"
            />

            <circle cx="185" cy="177" r="2" fill="#FFE2A9" />
            <circle cx="762" cy="114" r="2.5" fill="#FFE2A9" />
            <circle cx="206" cy="242" r="1.5" fill="#FFA928" />
            <circle cx="724" cy="231" r="1.5" fill="#FFA928" />
            <circle cx="301" cy="105" r="2" fill="#FFE2A9" />
            <circle cx="646" cy="88" r="1.5" fill="#FFE2A9" />
          </svg>

          <div className="scene-caption">
            <span className="caption-dot" />
            <span>Growing brighter, together</span>
          </div>
        </div>

        <footer className="story-footer">
          <div
            className="story-dots"
            aria-label="Choose a featured message"
          >
            {stories.map((item, index) => (
              <button
                key={item.highlight}
                type="button"
                aria-label={`Show message ${index + 1}: ${item.highlight}`}
                aria-pressed={activeStory === index}
                className={`story-dot ${
                  activeStory === index ? "is-active" : ""
                }`}
                onClick={() => setActiveStory(index)}
              />
            ))}
          </div>

          <span className="story-highlight">
            <Sparkles size={14} strokeWidth={1.8} />
            {story.highlight}
          </span>
        </footer>
      </section>

      <section
        className="login-form-panel"
        data-theme={theme}
        aria-label="Sign in to your account"
      >
        <button
          type="button"
          className="theme-toggle"
          aria-label={`Switch to ${
            theme === "light" ? "dark" : "light"
          } mode`}
          aria-pressed={theme === "dark"}
          onClick={() =>
            setTheme((current) =>
              current === "light" ? "dark" : "light"
            )
          }
        >
          {theme === "light" ? (
            <Moon size={16} />
          ) : (
            <Sun size={16} />
          )}

          <span>
            {theme === "light"
              ? "Dark appearance"
              : "Light appearance"}
          </span>
        </button>

        <div className="login-content">
          <div className="mobile-login-brand">
            <div className="login-brand-crest">
              <Image
                src="/logo.png"
                alt=""
                width={50}
                height={36}
                priority
              />
            </div>

            <div className="login-brand-copy">
              <span className="login-brand-name">
                The Creative Schooling System
                <span className="brand-trademark">™</span>
              </span>

              <span className="login-brand-tagline">
                A Project of RHB Group
              </span>
            </div>
          </div>

          <div className="login-heading">
            <div className="login-heading-icon">
              <span className="heading-icon-halo" />
              <GraduationCap
                size={24}
                strokeWidth={1.7}
              />
            </div>

            <p className="login-kicker">
              School Director : Rashid Hussain
            </p>

            <h2>
              Welcome back<span>.</span>
            </h2>

            <p className="login-intro">
              Sign in to continue to your TCSS workspace.
            </p>
          </div>

          <form
            onSubmit={handleLogin}
            className="login-form"
          >
            <div className="login-field">
              <label htmlFor="login-email">
                Email address
              </label>

              <div className="login-input-wrap">
                <Mail
                  className="input-icon"
                  size={18}
                  strokeWidth={1.7}
                />

                <input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(event) =>
                    setEmail(event.target.value)
                  }
                  placeholder="name@school.com"
                  required
                  maxLength={254}
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                />
              </div>
            </div>

            <div className="login-field">
              <div className="field-label-row">
                <label htmlFor="login-password">
                  Password
                </label>

                <Link
                  href="/forgot-password"
                  className="forgot-link"
                >
                  Forgot password?
                </Link>
              </div>

              <div className="login-input-wrap">
                <LockKeyhole
                  className="input-icon"
                  size={18}
                  strokeWidth={1.7}
                />

                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(event) =>
                    setPassword(event.target.value)
                  }
                  placeholder="Enter your password"
                  required
                  autoComplete="current-password"
                />

                <button
                  type="button"
                  className="password-toggle"
                  onClick={() =>
                    setShowPassword((visible) => !visible)
                  }
                  aria-label={
                    showPassword
                      ? "Hide password"
                      : "Show password"
                  }
                  aria-pressed={showPassword}
                >
                  {showPassword ? (
                    <EyeOff
                      size={18}
                      strokeWidth={1.7}
                    />
                  ) : (
                    <Eye
                      size={18}
                      strokeWidth={1.7}
                    />
                  )}
                </button>
              </div>
            </div>

            <label className="remember-option">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(event) =>
                  setRememberMe(event.target.checked)
                }
              />

              <span
                className="remember-check"
                aria-hidden="true"
              >
                <span />
              </span>

              <span>Keep me signed in</span>
            </label>

            {errorMessage && (
              <div
                className="login-error"
                role="alert"
              >
                <span className="error-mark">!</span>
                <span>{errorMessage}</span>
              </div>
            )}

            <button
              type="submit"
              className="login-submit"
              disabled={loading}
            >
              <span>
                {loading
                  ? "Signing you in..."
                  : "Sign in to TCSS"}
              </span>

              {loading ? (
                <span
                  className="login-spinner"
                  aria-hidden="true"
                />
              ) : (
                <ArrowRight
                  size={18}
                  strokeWidth={1.8}
                />
              )}
            </button>
          </form>

          <div className="login-assurance">
            <ShieldCheck
              size={16}
              strokeWidth={1.7}
            />

            <span>
              Your school community, securely connected
            </span>
          </div>

          <footer className="login-legal">
            <span>
              © 2026 The Creative Schooling System™
            </span>

            <span className="legal-separator" />

            <span>A Project of RHB Group</span>
          </footer>
        </div>

        <div
          className="login-bottom-mark"
          aria-hidden="true"
        >
          <span />
          <span />
          <span />
        </div>
      </section>
    </main>
  );
}
