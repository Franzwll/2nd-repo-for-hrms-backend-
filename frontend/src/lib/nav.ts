import {
  LayoutDashboard,
  Users,
  Megaphone,
  UserCheck,
  UserCog,
  UserPlus,
  Briefcase,
  Network,
  Building,
  Building2,
  FolderOpen,
  Headset,
  ScrollText,
  Settings,
  createLucideIcon,
  type LucideIcon,
} from "lucide-react";

import { essPageIcons } from "@/components/modules/ess/shared/essPageIcons";

export type Role = "superadmin" | "admin" | "employee";

export type NavItem = {
  label: string;
  to: string;
  icon: LucideIcon;
  children?: { label: string; to: string; icon?: LucideIcon }[];
};

export const roleMeta: Record<
  Role,
  { label: string; user: string; initials: string; base: string }
> = {
  superadmin: {
    label: "Super Admin",
    user: "Bullseur Santiago",
    initials: "BS",
    base: "/superadmin",
  },
  admin: { label: "Admin", user: "Juan Dela Cruz", initials: "JD", base: "/admin" },
  employee: { label: "Employee", user: "Kevin Dela Cruz", initials: "KD", base: "/employee" },
};

const recruitmentChildren = (base: string) => [
  { label: "Applicant Management", to: `${base}/applicants`, icon: Users },
  { label: "Recruitment Management", to: `${base}/recruitment`, icon: Briefcase },
  { label: "New Hire Onboarding", to: `${base}/onboarding`, icon: UserPlus },
];

const essChildren = (base: string) => [
  { label: "My Attendance", to: `${base}/ess?category=Attendance`, icon: essPageIcons.attendance },
  { label: "My Payroll", to: `${base}/ess?category=Payroll`, icon: essPageIcons.payroll },
  { label: "My Performance", to: `${base}/ess?category=Promotion`, icon: essPageIcons.performance },
  { label: "My Documents", to: `${base}/ess?category=Documents`, icon: essPageIcons.documents },
  { label: "My Request", to: `${base}/my-requests`, icon: essPageIcons.request },
  { label: "My Feed", to: `${base}/ess?category=Recognition`, icon: essPageIcons.feed },
  { label: "HR AI Assistant", to: `${base}/ai`, icon: essPageIcons.ai },
];

const myEssChildren = (base: string) => [
  { label: "My Attendance", to: `${base}/my-ess?category=Attendance`, icon: essPageIcons.attendance },
  { label: "My Payroll", to: `${base}/my-ess?category=Payroll`, icon: essPageIcons.payroll },
  { label: "My Performance", to: `${base}/my-ess?category=Promotion`, icon: essPageIcons.performance },
  { label: "My Documents", to: `${base}/my-ess?category=Documents`, icon: essPageIcons.documents },
  { label: "My Request", to: `${base}/my-requests`, icon: essPageIcons.request },
  { label: "My Feed", to: `${base}/my-ess?category=Recognition`, icon: essPageIcons.feed },
];

const hcmChildren = (base: string) => [
  { label: "Organizational Chart", to: `${base}/org-chart`, icon: Network },
  { label: "Department & Position", to: `${base}/dept-pos`, icon: Building },
];

export function navForRole(role: Role): NavItem[] {
  const base = roleMeta[role].base;

  if (role === "employee") {
    return [
      { label: "Dashboard", to: base, icon: LayoutDashboard },
      {
        label: "Employee Self-Service",
        to: `${base}/ess`,
        icon: Headset,
        children: essChildren(base),
      },
      { label: "Onboarding", to: `${base}/onboarding`, icon: essPageIcons.onboarding },
      { label: "Settings", to: `${base}/settings`, icon: Settings },
    ];
  }

  const myEssItem: NavItem = {
    label: "My ESS",
    to: `${base}/my-ess`,
    icon: UserCheck,
    children: myEssChildren(base),
  };

  const recruitmentItem: NavItem = {
    label: "Recruitment & Onboarding",
    to: `${base}/applicants`,
    icon: Megaphone,
    children: recruitmentChildren(base),
  };

  const coreHcmItem: NavItem = {
    label: "Core HCM",
    to: `${base}/org-chart`,
    icon: Building2,
    children: hcmChildren(base),
  };

  const employeeRecordsItem: NavItem = {
    label: "Employee Records",
    to: `${base}/employees`,
    icon: FolderOpen,
  };

  const essManagementItem: NavItem = {
    label: "ESS Management",
    to: `${base}/ess`,
    icon: UserCog,
  };

  const userManagementIcon = createLucideIcon("user-management-shield", [
    [
      "path",
      {
        d: "M12 2.5 4.5 5.5v6c0 5 3.2 9.6 7.5 11 4.3-1.4 7.5-6 7.5-11v-6L12 2.5Z",
        key: "shield",
      },
    ],
    [
      "circle",
      {
        cx: "12",
        cy: "9.25",
        r: "2.5",
        key: "head",
      },
    ],
    [
      "path",
      {
        d: "M7.75 16c.65-1.95 2.3-3.25 4.25-3.25s3.6 1.3 4.25 3.25",
        key: "shoulders",
      },
    ],
  ]);

  if (role === "admin") {
    return [
      { label: "Dashboard", to: base, icon: LayoutDashboard },
      myEssItem,
      recruitmentItem,
      coreHcmItem,
      employeeRecordsItem,
      essManagementItem,
      { label: "Settings", to: `${base}/settings`, icon: Settings },
    ];
  }

  if (role === "superadmin") {
    return [
      { label: "Dashboard", to: base, icon: LayoutDashboard },
      recruitmentItem,
      coreHcmItem,
      employeeRecordsItem,
      essManagementItem,
      { label: "User Management", to: `${base}/users`, icon: userManagementIcon },
      { label: "Audit Logs", to: `${base}/audit`, icon: ScrollText },
      { label: "Settings", to: `${base}/settings`, icon: Settings },
    ];
  }

  return [];
}

export const iconRegistry = { Users, UserCheck };
