"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import configs from "@/config";
import { LifeBuoy, Mail } from "lucide-react";

const CustomerSupport = () => {
  return (
    <div className="mt-6">
      <Card className="w-full">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex text-accent items-center gap-2">
              <LifeBuoy className="h-6 w-6 text-muted-foreground" />
              <CardTitle>Customer Support</CardTitle>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid gap-4">
            <Button
              variant="outline"
              className="h-auto justify-start gap-3 p-4 hover:bg-card-foreground"
              onClick={() =>
                (window.location.href = `mailto:${configs.supportEmail}`)
              }
            >
              <div className="rounded-full bg-primary/10 p-2">
                <Mail className="h-5 w-5 text-primary" />
              </div>
              <div className="flex flex-col items-start">
                <span className="font-medium">Email Support</span>
                <span className="text-sm text-muted-foreground">
                  {configs.supportEmail}
                </span>
              </div>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default CustomerSupport;
