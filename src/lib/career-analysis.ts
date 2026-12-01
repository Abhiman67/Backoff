export const CAREER_ROLES = ["frontend", "backend", "fullstack", "data", "mobile", "devops"] as const;
export type CareerRole = (typeof CAREER_ROLES)[number];

const SKILLS = [
  "react", "next.js", "typescript", "javascript", "python", "java", "sql", "postgresql",
  "mongodb", "git", "docker", "aws", "tailwind", "rest", "graphql", "ci/cd",
  "communication", "teamwork", "problem solving", "data structures", "algorithms",
  "html", "css", "node", "testing",
] as const;
type CareerSkill = (typeof SKILLS)[number];

const ROLE_REQUIREMENTS: Record<CareerRole, readonly CareerSkill[]> = {
  frontend: ["react", "typescript", "next.js", "tailwind", "html", "css", "testing"],
  backend: ["node", "python", "sql", "postgresql", "rest", "git", "testing", "docker"],
  fullstack: ["react", "node", "typescript", "next.js", "sql", "git", "docker", "testing"],
  data: ["python", "sql", "postgresql", "data structures", "problem solving", "testing"],
  mobile: ["javascript", "typescript", "react", "git", "rest", "testing"],
  devops: ["git", "docker", "aws", "ci/cd", "node", "python", "sql", "testing"],
};

function interviewQuestionFor(skill: string) {
  switch (skill) {
    case "testing":
      return "How do you approach unit testing and integration testing in your projects?";
    case "docker":
      return "Can you explain containerization and how you use Docker in development vs production?";
    case "sql":
    case "postgresql":
      return "Explain index optimization and how relational joins work under the hood.";
    case "typescript":
      return "What are generics and discriminated unions in TypeScript?";
    default:
      return `How have you applied ${skill} in past projects or academic coursework?`;
  }
}

function containsSkill(text: string, skill: CareerSkill) {
  const escapedSkill = skill.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escapedSkill}(?=$|[^a-z0-9])`).test(text);
}

export function analyzeCareerResume(text: string, targetRole: CareerRole) {
  const normalizedText = text.toLocaleLowerCase();
  const skills = SKILLS.filter((skill) => containsSkill(normalizedText, skill));
  const requirements = ROLE_REQUIREMENTS[targetRole];
  const strengths = requirements.filter((skill) => skills.includes(skill));
  const missing = requirements.filter((skill) => !strengths.includes(skill));
  const atsScore = Math.round((strengths.length / requirements.length) * 100);
  const matchTier = atsScore >= 80 ? "High Match" : atsScore >= 50 ? "Moderate Match" : "Developing Match";

  return {
    atsScore,
    matchTier,
    skills,
    strengths: strengths.slice(0, 6),
    missing,
    plan: missing.map((skill) => `Build and document a small ${skill} example. Add it to your resume only after you have completed the work.`),
    interviewQuestions: missing.slice(0, 3).map(interviewQuestionFor),
  };
}
