import { useState, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/hooks/use-toast";
import { Plus, Pencil, Trash2, Video, Eye, EyeOff, Upload, X, Loader2 } from "lucide-react";

interface Tutorial {
  id: string;
  title: string;
  description: string | null;
  youtube_url: string;
  thumbnail_url: string | null;
  visibility: "agents" | "admins" | "both";
  sort_order: number;
  is_active: boolean;
  created_at: string;
}

interface TutorialForm {
  title: string;
  description: string;
  youtube_url: string;
  thumbnail_url: string;
  visibility: "agents" | "admins" | "both";
}

const extractYoutubeId = (url: string): string | null => {
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/;
  const match = url.match(regExp);
  return match && match[2].length === 11 ? match[2] : null;
};

export default function TutorialManagement() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingTutorial, setEditingTutorial] = useState<Tutorial | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [thumbnailPreview, setThumbnailPreview] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState<TutorialForm>({
    title: "",
    description: "",
    youtube_url: "",
    thumbnail_url: "",
    visibility: "both",
  });

  const { data: tutorials, isLoading } = useQuery({
    queryKey: ["tutorials-management"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tutorials")
        .select("*")
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Tutorial[];
    },
  });

  const uploadThumbnail = async (file: File): Promise<string> => {
    const fileExt = file.name.split(".").pop();
    const fileName = `${crypto.randomUUID()}.${fileExt}`;
    const { error: uploadError } = await supabase.storage
      .from("tutorial-thumbnails")
      .upload(fileName, file, { upsert: true });
    if (uploadError) throw uploadError;
    const { data: urlData } = supabase.storage
      .from("tutorial-thumbnails")
      .getPublicUrl(fileName);
    return urlData.publicUrl;
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast({ title: "Please select an image file", variant: "destructive" });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast({ title: "Image must be less than 5MB", variant: "destructive" });
      return;
    }
    setIsUploading(true);
    try {
      const url = await uploadThumbnail(file);
      setForm({ ...form, thumbnail_url: url });
      setThumbnailPreview(url);
      toast({ title: "Thumbnail uploaded" });
    } catch (error) {
      toast({ title: "Upload failed", description: (error as Error).message, variant: "destructive" });
    } finally {
      setIsUploading(false);
    }
  };

  const removeThumbnail = () => {
    setForm({ ...form, thumbnail_url: "" });
    setThumbnailPreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const createMutation = useMutation({
    mutationFn: async (data: TutorialForm) => {
      const { error } = await supabase.from("tutorials").insert({
        title: data.title,
        description: data.description || null,
        youtube_url: data.youtube_url,
        thumbnail_url: data.thumbnail_url || null,
        visibility: data.visibility,
        created_by: user?.id,
        sort_order: (tutorials?.length || 0) + 1,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Tutorial added successfully" });
      queryClient.invalidateQueries({ queryKey: ["tutorials-management"] });
      resetForm();
    },
    onError: (error) => {
      toast({ title: "Error adding tutorial", description: error.message, variant: "destructive" });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<TutorialForm & { is_active: boolean }> }) => {
      const { error } = await supabase.from("tutorials").update(data).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Tutorial updated successfully" });
      queryClient.invalidateQueries({ queryKey: ["tutorials-management"] });
      resetForm();
    },
    onError: (error) => {
      toast({ title: "Error updating tutorial", description: error.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("tutorials").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Tutorial deleted successfully" });
      queryClient.invalidateQueries({ queryKey: ["tutorials-management"] });
    },
    onError: (error) => {
      toast({ title: "Error deleting tutorial", description: error.message, variant: "destructive" });
    },
  });

  const resetForm = () => {
    setForm({ title: "", description: "", youtube_url: "", thumbnail_url: "", visibility: "both" });
    setEditingTutorial(null);
    setIsDialogOpen(false);
    setThumbnailPreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleEdit = (tutorial: Tutorial) => {
    setEditingTutorial(tutorial);
    setForm({
      title: tutorial.title,
      description: tutorial.description || "",
      youtube_url: tutorial.youtube_url,
      thumbnail_url: tutorial.thumbnail_url || "",
      visibility: tutorial.visibility,
    });
    setThumbnailPreview(tutorial.thumbnail_url || null);
    setIsDialogOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.youtube_url.trim()) {
      toast({ title: "Please fill in required fields", variant: "destructive" });
      return;
    }
    if (!extractYoutubeId(form.youtube_url)) {
      toast({ title: "Invalid YouTube URL", variant: "destructive" });
      return;
    }
    if (!form.thumbnail_url.trim()) {
      toast({ title: "Please upload a thumbnail", variant: "destructive" });
      return;
    }
    if (editingTutorial) {
      updateMutation.mutate({ id: editingTutorial.id, data: form });
    } else {
      createMutation.mutate(form);
    }
  };

  const toggleActive = (tutorial: Tutorial) => {
    updateMutation.mutate({ id: tutorial.id, data: { is_active: !tutorial.is_active } });
  };

  const getVisibilityBadge = (visibility: string) => {
    switch (visibility) {
      case "agents":
        return <Badge variant="secondary">Agents Only</Badge>;
      case "admins":
        return <Badge variant="outline">Admins Only</Badge>;
      default:
        return <Badge>Everyone</Badge>;
    }
  };

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Tutorial Management</h1>
            <p className="text-muted-foreground">Manage video tutorials for your users</p>
          </div>
          <Dialog open={isDialogOpen} onOpenChange={(open) => { if (!open) resetForm(); setIsDialogOpen(open); }}>
            <DialogTrigger asChild>
              <Button><Plus className="h-4 w-4 mr-2" /> Add Tutorial</Button>
            </DialogTrigger>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle>{editingTutorial ? "Edit Tutorial" : "Add New Tutorial"}</DialogTitle>
              </DialogHeader>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="title">Title *</Label>
                  <Input
                    id="title"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="Getting Started with the Platform"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="youtube_url">YouTube URL *</Label>
                  <Input
                    id="youtube_url"
                    value={form.youtube_url}
                    onChange={(e) => setForm({ ...form, youtube_url: e.target.value })}
                    placeholder="https://www.youtube.com/watch?v=..."
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="description">Description</Label>
                  <Textarea
                    id="description"
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    placeholder="Brief description of the tutorial..."
                    rows={3}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Thumbnail *</Label>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleFileChange}
                    className="absolute h-px w-px opacity-0 overflow-hidden"
                  />
                  {thumbnailPreview || form.thumbnail_url ? (
                    <div className="relative w-full aspect-video rounded-lg overflow-hidden border">
                      <img
                        src={thumbnailPreview || form.thumbnail_url}
                        alt="Thumbnail preview"
                        className="w-full h-full object-cover"
                      />
                      <Button
                        type="button"
                        variant="destructive"
                        size="icon"
                        className="absolute top-2 right-2 h-8 w-8"
                        onClick={removeThumbnail}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full h-24 border-dashed"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isUploading}
                    >
                      {isUploading ? (
                        <Loader2 className="h-5 w-5 animate-spin mr-2" />
                      ) : (
                        <Upload className="h-5 w-5 mr-2" />
                      )}
                      {isUploading ? "Uploading..." : "Upload Thumbnail"}
                    </Button>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="visibility">Who can see this?</Label>
                  <Select value={form.visibility} onValueChange={(v: "agents" | "admins" | "both") => setForm({ ...form, visibility: v })}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="both">Everyone (Admins & Agents)</SelectItem>
                      <SelectItem value="admins">Admins Only</SelectItem>
                      <SelectItem value="agents">Agents Only</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex justify-end gap-2 pt-4">
                  <Button type="button" variant="outline" onClick={resetForm}>Cancel</Button>
                  <Button type="submit" disabled={createMutation.isPending || updateMutation.isPending}>
                    {editingTutorial ? "Update" : "Add"} Tutorial
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        </div>

        {isLoading ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <Card key={i} className="animate-pulse">
                <div className="aspect-video bg-muted" />
                <CardContent className="p-4 space-y-2">
                  <div className="h-4 bg-muted rounded w-3/4" />
                  <div className="h-3 bg-muted rounded w-1/2" />
                </CardContent>
              </Card>
            ))}
          </div>
        ) : tutorials?.length === 0 ? (
          <Card className="p-12 text-center">
            <Video className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
            <h3 className="font-semibold text-lg">No tutorials yet</h3>
            <p className="text-muted-foreground mb-4">Add your first tutorial to help users learn the platform</p>
            <Button onClick={() => setIsDialogOpen(true)}><Plus className="h-4 w-4 mr-2" /> Add Tutorial</Button>
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {tutorials?.map((tutorial) => (
              <Card key={tutorial.id} className={`overflow-hidden ${!tutorial.is_active ? "opacity-60" : ""}`}>
                <div className="relative aspect-video bg-muted">
                  {tutorial.thumbnail_url ? (
                    <img
                      src={tutorial.thumbnail_url}
                      alt={tutorial.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <Video className="h-12 w-12 text-muted-foreground" />
                    </div>
                  )}
                  <div className="absolute top-2 right-2">
                    {getVisibilityBadge(tutorial.visibility)}
                  </div>
                </div>
                <CardContent className="p-4">
                  <h3 className="font-semibold line-clamp-1">{tutorial.title}</h3>
                  {tutorial.description && (
                    <p className="text-sm text-muted-foreground line-clamp-2 mt-1">{tutorial.description}</p>
                  )}
                  <div className="flex items-center justify-between mt-4">
                    <div className="flex items-center gap-2">
                      <Button variant="ghost" size="icon" onClick={() => handleEdit(tutorial)}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => toggleActive(tutorial)}
                        title={tutorial.is_active ? "Hide tutorial" : "Show tutorial"}
                      >
                        {tutorial.is_active ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="text-destructive hover:text-destructive"
                        onClick={() => {
                          if (confirm("Delete this tutorial?")) deleteMutation.mutate(tutorial.id);
                        }}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
    </div>
  );
}
